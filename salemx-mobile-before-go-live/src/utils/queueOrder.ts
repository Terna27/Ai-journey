export type RepeatMode = "off" | "all" | "one";

export function buildQueueOrder(length: number, current: number, shuffle: boolean) {
  const order = Array.from({ length }, (_, index) => index);
  if (!shuffle) return order;
  const rest = order.filter(index => index !== current);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return current >= 0 && current < length ? [current, ...rest] : rest;
}

export function adjacentQueueIndex(order: number[], current: number, direction: 1 | -1, repeat: RepeatMode) {
  const position = order.indexOf(current);
  if (position < 0 || !order.length) return -1;
  const target = position + direction;
  if (target >= 0 && target < order.length) return order[target];
  return repeat === "all" ? order[(target + order.length) % order.length] : -1;
}
