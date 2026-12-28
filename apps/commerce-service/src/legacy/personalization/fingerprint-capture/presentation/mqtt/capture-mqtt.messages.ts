import { CAPTURE_TOPIC_PREFIX } from '../../application/capture-topics';

const TOPIC = new RegExp(
  `^${CAPTURE_TOPIC_PREFIX}/([A-Za-z0-9_-]{1,80})/(attempts|hello|status)$`,
);

export interface ParsedTopic {
  readonly deviceCode: string;
  readonly kind: 'attempts' | 'hello' | 'status';
}

/** The device code comes only from the topic, validated here. */
export function parseCaptureTopic(topic: string): ParsedTopic | undefined {
  const match = TOPIC.exec(topic);
  if (match === null) {
    return undefined;
  }
  return { deviceCode: match[1], kind: match[2] as ParsedTopic['kind'] };
}
