/** run(item) for every item, started in their order and at most `jobs` at a time: the results, in the order of the items. */
export async function inPool(items, jobs, run) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await run(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, worker));
  return results;
}
