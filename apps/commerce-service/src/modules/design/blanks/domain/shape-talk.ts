import type {
  ShapeAnswer,
  ShapeLine,
  ShapeQuestion,
  ShapeStatus,
} from '@app/contracts';

/** The analyzer takes no more lines than this. */
const MAX_LINES = 12;
const MAX_LINE_LENGTH = 4000;
/** Of what is kept with a version. */
const MAX_INPUT_LENGTH = 4000;

/** What the analyzer made of one message. */
export interface ShapeAnalysis {
  readonly status: ShapeStatus;
  readonly reply: string;
  readonly notice?: string;
  readonly questions: readonly ShapeQuestion[];
  /** The shape so far, sent back with the next message exactly as it came. */
  readonly spec: Readonly<Record<string, unknown>>;
  readonly summary?: string;
  readonly meshyPrompt?: string;
}

export interface ShapeMessage {
  readonly message?: string;
  readonly answers: readonly ShapeAnswer[];
}

/** The talk about the shape of one design. */
export interface ShapeTalk {
  /** Changes with every write. */
  readonly rev: string;
  readonly history: readonly ShapeLine[];
  /** What was made of the last message. */
  readonly analysis: ShapeAnalysis;
}

/** What Meshy may be asked for: only what the customer could read in a READY answer. */
export function readyPrompt(
  talk: Pick<ShapeTalk, 'analysis'> | undefined,
): string | undefined {
  return talk?.analysis.status === 'READY'
    ? talk.analysis.meshyPrompt
    : undefined;
}

export function continueTalk(
  talk: ShapeTalk | undefined,
  message: ShapeMessage,
  analysis: ShapeAnalysis,
): Omit<ShapeTalk, 'rev'> {
  return {
    history: [
      ...(talk?.history ?? []),
      { role: 'user', content: said(message) } as const,
      { role: 'assistant', content: cut(analysis.reply) } as const,
    ].slice(-MAX_LINES),
    analysis,
  };
}

/** The words of the customer that led to a prompt. */
export function userInput(talk: ShapeTalk): string {
  return talk.history
    .filter(({ role }) => role === 'user')
    .map(({ content }) => content)
    .join('\n')
    .slice(-MAX_INPUT_LENGTH);
}

function said({ message, answers }: ShapeMessage): string {
  const picked = answers.map(({ label, value }) => label ?? value).join(', ');
  return cut([picked, message].filter(Boolean).join('\n'));
}

function cut(content: string): string {
  return content.slice(0, MAX_LINE_LENGTH);
}
