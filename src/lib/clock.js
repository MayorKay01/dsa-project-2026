export function createClock(initialTime = Date.now()) {
  let currentTime = initialTime;

  return {
    now() {
      return currentTime;
    },

    set(time) {
      currentTime = time;
    },

    advance(milliseconds) {
      currentTime += milliseconds;
      return currentTime;
    },
  };
}
