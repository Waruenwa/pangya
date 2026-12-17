// The aiming budget is separate from gauge timing and fixed-step ball physics.
const TURN_MS = 40000;
const BONUS_MS = 10000;

export class TurnTimer {
  constructor() {
    this.bonusUsed = false;
    this.resetTurn();
  }

  resetTurn() {
    this.remaining = TURN_MS;
    this.extra = false;
    this.noticeUntil = 0;
    this.penaltyNotice = false;
    this.pause();
  }

  pause() {
    this.last = null;
  }

  get seconds() { return Math.ceil(this.remaining / 1000); }

  update(now, ready) {
    this.penaltyNotice = now < this.noticeUntil;
    if (!ready) {
      this.pause();
      return;
    }
    const previous = this.seconds;
    this.remaining -= Math.max(0, now - (this.last ?? now));
    this.last = now;
    if (this.remaining <= 0 && !this.bonusUsed) {
      this.bonusUsed = true;
      this.extra = true;
      this.remaining += BONUS_MS;
      if (this.remaining > 0) return 'extraTime';
    }
    if (this.remaining <= 0) {
      this.resetTurn();
      this.last = now;
      this.noticeUntil = now + 2500;
      this.penaltyNotice = true;
      return 'timeOver';
    }
    if (this.seconds <= 5 && this.seconds !== previous) return 'tick';
  }

  snapshot() {
    return {
      seconds: this.seconds, extra: this.extra, bonusAvailable: !this.bonusUsed,
      fraction: this.remaining / (this.extra ? BONUS_MS : TURN_MS),
      penalty: this.penaltyNotice,
    };
  }
}
