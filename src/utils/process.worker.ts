import { run, type Job } from './pipeline';
self.onmessage = async ({ data }: { data: Job }) => {
  try {
    const result = await run(data);
    postMessage({ result }, { transfer: [result.bytes.buffer] });
  } catch (e) {
    postMessage({ error: String(e) });
  }
};
