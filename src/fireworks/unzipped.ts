/** A file that is gzip by itself, unless the server has said so and the browser has unpacked it already. */
export async function unzipped(file: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(file, 0, 2);
  return a === 0x1f && b === 0x8b ? new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : file;
}
