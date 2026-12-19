/**
 * Glicko-2 rating update (Glickman, 2012, "Example of the Glicko-2 system").
 * Used for the ChessLab puzzle rating: the player is rated against puzzles
 * whose ratings are taken from the source dataset and held fixed.
 * This is a ChessLab-local rating; it is not a Lichess, Chess.com or FIDE rating.
 */

export interface Glicko {
  rating: number;
  rd: number;
  vol: number;
}

export const DEFAULT_GLICKO: Glicko = { rating: 1500, rd: 350, vol: 0.06 };
const SCALE = 173.7178;
const TAU = 0.5;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const E = (mu: number, muj: number, phij: number) => 1 / (1 + Math.exp(-g(phij) * (mu - muj)));

export function expectedScore(player: Glicko, opponent: { rating: number; rd: number }): number {
  return E((player.rating - 1500) / SCALE, (opponent.rating - 1500) / SCALE, opponent.rd / SCALE);
}

export function updateGlicko(player: Glicko, opponent: { rating: number; rd: number }, score: 0 | 0.5 | 1): Glicko {
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.rd / SCALE;
  const muj = (opponent.rating - 1500) / SCALE;
  const phij = opponent.rd / SCALE;
  const gj = g(phij);
  const ej = E(mu, muj, phij);
  const v = 1 / (gj * gj * ej * (1 - ej));
  const delta = v * gj * (score - ej);

  // Volatility via the Illinois algorithm.
  const a = Math.log(player.vol * player.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else fA /= 2;
    B = C;
    fB = fC;
  }
  const volNew = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + volNew * volNew);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * gj * (score - ej);
  return {
    rating: muNew * SCALE + 1500,
    rd: Math.max(45, Math.min(350, phiNew * SCALE)),
    vol: volNew,
  };
}
