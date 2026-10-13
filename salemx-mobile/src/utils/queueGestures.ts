export const QUEUE_ROW_HEIGHT = 76;
export function queueDropPosition(position: number, deltaY: number, length: number) {
 return Math.max(0, Math.min(length - 1, position + Math.round(deltaY / QUEUE_ROW_HEIGHT)));
}
export function shouldDismissQueueRow(deltaX: number, width: number) {
 return width > 0 && Math.abs(deltaX) >= width / 2;
}
