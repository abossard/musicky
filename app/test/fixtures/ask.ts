const TRIES = 6;

/** `fetch` for tests. A very busy computer can lose new connections, also local ones. That is not a fault of Musicky, so this asks again. */
export async function ask(...question: Parameters<typeof fetch>): Promise<Response> {
  for (let i = 1; ; i++) {
    try {
      return await fetch(...question);
    } catch (error) {
      const { code } = ((error as Error).cause ?? {}) as { code?: string };
      if (i === TRIES || code !== 'UND_ERR_CONNECT_TIMEOUT') throw error;
    }
  }
}
