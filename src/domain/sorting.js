/**
 * Stable merge sort implementation.
 * Returns a new sorted array without modifying the original.
 *
 * Time complexity: O(n log n)
 * Space complexity: O(n)
 */
export function mergeSort(items, compare) {
  if (!Array.isArray(items)) {
    throw new TypeError("items must be an array");
  }

  if (typeof compare !== "function") {
    throw new TypeError("compare must be a function");
  }

  if (items.length <= 1) {
    return [...items];
  }

  const middle = Math.floor(items.length / 2);

  const left = mergeSort(items.slice(0, middle), compare);
  const right = mergeSort(items.slice(middle), compare);

  return merge(left, right, compare);
}

function merge(left, right, compare) {
  const result = [];
  let leftIndex = 0;
  let rightIndex = 0;

  while (leftIndex < left.length && rightIndex < right.length) {
    // Choosing left on equality preserves stability.
    if (compare(left[leftIndex], right[rightIndex]) <= 0) {
      result.push(left[leftIndex]);
      leftIndex++;
    } else {
      result.push(right[rightIndex]);
      rightIndex++;
    }
  }

  return result.concat(left.slice(leftIndex), right.slice(rightIndex));
}
