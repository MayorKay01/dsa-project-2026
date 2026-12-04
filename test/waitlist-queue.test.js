import test from "node:test";
import assert from "node:assert/strict";
import { Queue } from "../src/domain/waitlistQueue.js";

test("enqueue adds items in FIFO order", () => {
  const queue = new Queue();

  queue.enqueue("Ada");
  queue.enqueue("Bayo");
  queue.enqueue("Chika");

  assert.deepEqual(queue.toArray(), ["Ada", "Bayo", "Chika"]);
});

test("dequeue removes items from the front", () => {
  const queue = new Queue();

  queue.enqueue("Ada");
  queue.enqueue("Bayo");
  queue.enqueue("Chika");

  assert.equal(queue.dequeue(), "Ada");
  assert.equal(queue.dequeue(), "Bayo");
  assert.equal(queue.dequeue(), "Chika");
});

test("dequeue returns undefined when the queue is empty", () => {
  const queue = new Queue();

  assert.equal(queue.dequeue(), undefined);
});

test("peek returns the front item without removing it", () => {
  const queue = new Queue();

  queue.enqueue("Ada");
  queue.enqueue("Bayo");

  assert.equal(queue.peek(), "Ada");
  assert.equal(queue.peek(), "Ada");
  assert.equal(queue.size, 2);
});

test("size updates correctly after enqueue and dequeue", () => {
  const queue = new Queue();

  assert.equal(queue.size, 0);

  queue.enqueue("Ada");
  queue.enqueue("Bayo");

  assert.equal(queue.size, 2);

  queue.dequeue();

  assert.equal(queue.size, 1);
});

test("queue can be reused after becoming empty", () => {
  const queue = new Queue();

  queue.enqueue("Ada");
  assert.equal(queue.dequeue(), "Ada");

  queue.enqueue("Bayo");

  assert.equal(queue.peek(), "Bayo");
  assert.equal(queue.dequeue(), "Bayo");
  assert.equal(queue.size, 0);
});
