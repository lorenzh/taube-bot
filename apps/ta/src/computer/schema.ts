import * as z from 'zod';

const point = { x: z.int().min(0).max(1919), y: z.int().min(0).max(1079) };
export const inputs = {
  screenshot: z.strictObject({}),
  move: z.strictObject(point),
  click: z.strictObject({
    ...point,
    button: z.enum(['left', 'middle', 'right']).default('left'),
    clicks: z.int().min(1).max(2).default(1),
  }),
  drag: z.strictObject({ ...point, toX: point.x, toY: point.y }),
  scroll: z.strictObject({
    direction: z.enum(['up', 'down']),
    steps: z.int().min(1).max(10).default(1),
  }),
  press_key: z.strictObject({
    key: z
      .string()
      .max(64)
      .regex(/^[A-Za-z0-9_]+(?:\+[A-Za-z0-9_]+)*$/),
  }),
  type: z.strictObject({
    text: z
      .string()
      .min(1)
      .max(256)
      .regex(/^[ -~]+$/),
  }),
};
export type Action = keyof typeof inputs;
export type ComputerRequest = {
  [A in Action]: A extends 'screenshot'
    ? { action: A }
    : { action: A } & z.infer<(typeof inputs)[A]>;
}[Action];

export function parseComputerRequest(value: unknown): ComputerRequest {
  const { action, ...args } = z.record(z.string(), z.unknown()).parse(value);
  if (typeof action !== 'string' || !Object.hasOwn(inputs, action))
    throw new Error('Invalid action');
  return { action, ...inputs[action as Action].parse(args) } as ComputerRequest;
}
