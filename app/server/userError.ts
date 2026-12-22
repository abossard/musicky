/** An error that the person can understand. The message goes to the browser. */
export class UserError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
  }
}
