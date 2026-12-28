import { HttpStatus } from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  BLANK_LIMITS,
  BLANK_REASONS,
  SHAPE_FIELDS,
  type ShapeMessageRequest,
} from '@app/contracts';
import {
  list,
  object,
  oneOf,
  text,
  type JsonIssue,
} from '../../../shared/ring-configuration';
import type { ShapeMessage } from '../domain/shape-talk';

const readable = text(/\S/, BLANK_LIMITS.ANSWER_LENGTH);
const answerList = list(
  object({ field: oneOf(SHAPE_FIELDS), value: readable }, { label: readable }),
  { max: BLANK_LIMITS.ANSWERS },
);
const messageText = text(/\S/, BLANK_LIMITS.MESSAGE_LENGTH);

export function readShapeMessage(request: ShapeMessageRequest): ShapeMessage {
  const message = request.message?.trim() || undefined;
  const answers = request.answers ?? [];
  const issues: JsonIssue[] = [];
  if (message === undefined && answers.length === 0) {
    issues.push({
      code: 'FIELD_REQUIRED',
      message: 'message: hãy nhập mô tả hoặc chọn một gợi ý',
      field: 'message',
    });
  }
  if (message !== undefined) messageText(message, 'message', issues);
  answerList(answers, 'answers', issues);
  if (issues.length > 0) {
    throw new ReasonedException(
      HttpStatus.BAD_REQUEST,
      BLANK_REASONS.DATA_INVALID,
      issues,
    );
  }
  return { message, answers };
}
