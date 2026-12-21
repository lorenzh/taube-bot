import type {
  MarkdownRequest,
  MarkdownResponse,
} from '@taube-bot/shared/contracts/markdown-worker';
import { renderPieces } from '../render/render-pieces';

/** The part of the worker scope this file uses; the app's TypeScript project has no worker types. */
interface WorkerScope {
  onmessage: ((event: { readonly data: MarkdownRequest }) => void) | null;
  postMessage(message: MarkdownResponse): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({ id: data.id, ok: true, pieces: renderPieces(data.text) });
  } catch {
    scope.postMessage({ id: data.id, ok: false });
  }
};
