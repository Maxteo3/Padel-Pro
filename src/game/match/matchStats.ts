import type { Team } from '../rules/scoring';
import type { TimingClass } from '../shots/timing';
export interface StrokeResult {
  time: number;
  speed: number;
  label: string;
  team: Team;
  byUser: boolean;
  timing: TimingClass;
}
export class MatchStats {
  count = 0;
  longest = 0;
  peak = 0;
  personalBest = 0;
  personalContacts = 0;
  perfect = 0;
  personalTotal = 0;
  recent: StrokeResult[] = [];
  get average() {
    return this.personalContacts ? Math.round(this.personalTotal / this.personalContacts) : 0;
  }
  add(s: StrokeResult, serve: boolean) {
    if (serve) this.count = 0;
    this.count++;
    this.longest = Math.max(this.longest, this.count);
    this.peak = Math.max(this.peak, s.speed);
    this.recent.push(s);
    if (this.recent.length > 10) this.recent.shift();
    if (s.byUser) {
      this.personalBest = Math.max(this.personalBest, s.speed);
      this.personalContacts++;
      this.personalTotal += s.speed;
      if (s.timing === 'perfect') this.perfect++;
    }
  }
}
