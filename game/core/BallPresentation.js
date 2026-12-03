// One tick of visual latency provides continuous rendering between fixed steps.
// Output and history are reused; this never writes to authoritative ball state.
export class BallPresentation {
  constructor(ball) {
    this.previous = { ...ball.position };
    this.position = { ...ball.position };
  }
  capture(ball) { Object.assign(this.previous, ball.position); }
  reset(ball) {
    this.capture(ball);
    Object.assign(this.position, ball.position);
  }
  sample(ball, alpha) {
    const weight = ball.moving ? Math.max(0, Math.min(1, alpha)) : 1;
    this.position.x = this.previous.x + (ball.position.x - this.previous.x) * weight;
    this.position.y = this.previous.y + (ball.position.y - this.previous.y) * weight;
    this.position.z = this.previous.z + (ball.position.z - this.previous.z) * weight;
    return this.position;
  }
}
