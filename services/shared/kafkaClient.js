import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Kafka, logLevel } from 'kafkajs';
import { decryptEnvelope, encryptEnvelope } from './cipher.js';

export const KAFKA_TOPICS = {
  BOOKING: 'appitrip.booking.events',
  REVIEW: 'appitrip.review.events',
  HOTEL: 'appitrip.hotel.events',
  AUTH: 'appitrip.auth.events',
  DLQ: 'appitrip.dlq'
};

let kafkaInstance = null;
let producerInstance = null;
let producerConnecting = null;
const activeConsumers = [];

function resolveSslConfig() {
  const inlineCa = process.env.KAFKA_CA_CERT;
  if (inlineCa && inlineCa.trim()) {
    return { rejectUnauthorized: true, ca: [inlineCa.replace(/\\n/g, '\n')] };
  }
  const caPath = process.env.KAFKA_CA_PATH ? path.resolve(process.env.KAFKA_CA_PATH) : '';
  if (caPath && fs.existsSync(caPath)) {
    return { rejectUnauthorized: true, ca: [fs.readFileSync(caPath, 'utf8')] };
  }
  return {
    rejectUnauthorized: process.env.KAFKA_SSL_REJECT_UNAUTHORIZED === 'true'
  };
}

function getCipherKeys() {
  const aesKey = process.env.KAFKA_AES_KEY || process.env.REDIS_AES_KEY;
  const hmacKey = process.env.KAFKA_HMAC_KEY || process.env.REDIS_HMAC_KEY;
  if (!aesKey || !hmacKey) return null;
  return { aesKey, hmacKey };
}

/** Check whether Aiven/Kafka broker configuration is active in env. */
export function isKafkaConfigured() {
  return Boolean((process.env.KAFKA_BROKERS || '').trim());
}

/** Build or return cached singleton KafkaJS client for this microservice. */
export function getKafkaClient(clientId = 'appitrip-service') {
  if (!isKafkaConfigured()) return null;
  if (kafkaInstance) return kafkaInstance;

  const brokers = process.env.KAFKA_BROKERS.split(',')
    .map((b) => b.trim())
    .filter(Boolean);

  const username = (process.env.KAFKA_SASL_USERNAME || '').trim();
  const password = process.env.KAFKA_SASL_PASSWORD || '';
  const mechanism = (process.env.KAFKA_SASL_MECHANISM || 'scram-sha-256').trim().toLowerCase();

  kafkaInstance = new Kafka({
    clientId,
    brokers,
    ssl: resolveSslConfig(),
    ...(username && password
      ? {
          sasl: {
            mechanism,
            username,
            password
          }
        }
      : {}),
    connectionTimeout: Number(process.env.KAFKA_CONNECT_TIMEOUT_MS) || 10_000,
    requestTimeout: Number(process.env.KAFKA_REQUEST_TIMEOUT_MS) || 15_000,
    logLevel: logLevel.ERROR
  });

  return kafkaInstance;
}

function encodeEventPayload(envelope) {
  const keys = getCipherKeys();
  if (!keys) return JSON.stringify(envelope);
  const cipher = encryptEnvelope(envelope, keys.aesKey, keys.hmacKey);
  return JSON.stringify({ _enc: 1, ...cipher });
}

function decodeEventPayload(rawBuffer) {
  const text = rawBuffer.toString('utf8');
  const parsed = JSON.parse(text);
  if (parsed && parsed._enc === 1) {
    const keys = getCipherKeys();
    if (!keys) {
      throw new Error('Encrypted Kafka message received without KAFKA_AES_KEY/HMAC_KEY');
    }
    return decryptEnvelope(parsed, keys.aesKey, keys.hmacKey, 7 * 24 * 60 * 60 * 1000);
  }
  return parsed;
}

async function getConnectedProducer(clientId) {
  if (!isKafkaConfigured()) return null;
  if (producerInstance) return producerInstance;
  if (producerConnecting) return producerConnecting;

  producerConnecting = (async () => {
    const kafka = getKafkaClient(clientId);
    const producer = kafka.producer({
      allowAutoTopicCreation: false,
      idempotent: false
    });
    await producer.connect();
    producerInstance = producer;
    console.log(`[kafka-producer] connected (${clientId})`);
    return producer;
  })().finally(() => {
    producerConnecting = null;
  });

  return producerConnecting;
}

/** Publish a structured domain event to Aiven Kafka (encrypted with AES-256-GCM when keys present). */
export async function publishKafkaEvent({
  clientId = 'appitrip-producer',
  topic,
  key,
  eventType,
  data,
  eventId = crypto.randomUUID()
}) {
  if (!isKafkaConfigured()) return { skipped: true, eventId };

  const producer = await getConnectedProducer(clientId);
  const envelope = {
    eventId,
    eventType,
    occurredAt: new Date().toISOString(),
    data
  };

  await producer.send({
    topic,
    messages: [
      {
        key: String(key ?? eventId),
        value: encodeEventPayload(envelope),
        headers: {
          'x-event-id': eventId,
          'x-event-type': eventType
        }
      }
    ]
  });

  return { ok: true, eventId };
}

/**
 * Start a resilient Kafka consumer group with encrypted payload decoding,
 * automatic retry attempts, and Dead-Letter Queue (appitrip.dlq) fallback.
 */
export async function startKafkaConsumer({
  clientId,
  groupId,
  topics,
  onEvent,
  maxRetries = 3
}) {
  if (!isKafkaConfigured()) return null;

  const kafka = getKafkaClient(clientId);
  const consumer = kafka.consumer({ groupId, sessionTimeout: 30_000 });
  await consumer.connect();
  await consumer.subscribe({
    topics: Array.isArray(topics) ? topics : [topics],
    fromBeginning: false
  });

  await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {
      let decoded;
      try {
        decoded = decodeEventPayload(message.value);
      } catch (decodeErr) {
        console.error(`[kafka-consumer:${groupId}] poison message decode error:`, decodeErr.message);
        await publishKafkaEvent({
          clientId,
          topic: KAFKA_TOPICS.DLQ,
          key: message.key?.toString() || 'decode-error',
          eventType: 'DLQ_DECODE_ERROR',
          data: { sourceTopic: topic, partition, error: decodeErr.message }
        }).catch(() => {});
        return;
      }

      let lastErr = null;
      for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
        try {
          await onEvent(decoded, { topic, partition, offset: message.offset });
          return;
        } catch (err) {
          lastErr = err;
          if (attempt < maxRetries) {
            await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
          }
        }
      }

      console.error(
        `[kafka-consumer:${groupId}] exhausted ${maxRetries} retries for ${decoded?.eventType} (${decoded?.eventId}):`,
        lastErr?.message
      );
      await publishKafkaEvent({
        clientId,
        topic: KAFKA_TOPICS.DLQ,
        key: message.key?.toString() || decoded?.eventId || 'dlq',
        eventType: 'DLQ_EVENT_FAILED',
        data: {
          sourceTopic: topic,
          groupId,
          originalEvent: decoded,
          error: lastErr?.message || 'Unknown consumer error'
        }
      }).catch(() => {});
    }
  });

  activeConsumers.push(consumer);
  console.log(`[kafka-consumer] group=${groupId} listening on [${[].concat(topics).join(', ')}]`);
  return consumer;
}

/** Pre-warm Kafka producer connection cleanly on service startup without blocking HTTP listen. */
export function warmKafkaProducer(clientId) {
  if (!isKafkaConfigured()) return;
  getConnectedProducer(clientId).catch((err) => {
    console.warn(`[kafka-producer] warmup skipped (${clientId}):`, err.message);
  });
}

/** Cleanly disconnect active Kafka producer and consumers during graceful shutdown. */
export async function shutdownKafkaClients() {
  const tasks = activeConsumers.map((c) => c.disconnect().catch(() => {}));
  if (producerInstance) {
    tasks.push(producerInstance.disconnect().catch(() => {}));
  }
  await Promise.all(tasks);
}
