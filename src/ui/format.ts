export function money(n: number): string {
  return `$${n.toLocaleString("en-US")}`;
}

export function shortMoney(n: number): string {
  if (Math.abs(n) >= 1000)
    return `$${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
  return `$${n}`;
}

export function railroadCount(n: number): string {
  return `${n} ${n === 1 ? "railroad" : "railroads"}`;
}
