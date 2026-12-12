
const commitQueue = [];

let processing = false;

const MAX_QUEUE_SIZE = 10;

async function processQueue() {
  if (processing) return;

  processing = true;

  try {
    while (commitQueue.length > 0) {
      const job = commitQueue.shift();

      try {
        const result = await job.task();
        job.resolve(result);
      } catch (error) {
        job.reject(error);
      }
    }
  } finally {
    processing = false;
  }
}

function enqueueDeployment(task) {
  if (commitQueue.length >= MAX_QUEUE_SIZE) {
    return Promise.reject(
      new Error('Deployment queue is full. Try again later.')
    );
  }

  return new Promise((resolve, reject) => {
    commitQueue.push({
      task,
      resolve,
      reject,
    });

    void processQueue();
  });
}

module.exports = enqueueDeployment;
