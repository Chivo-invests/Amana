export { Client } from "./client.js";
export * from "./types.js";

export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CDU5UC6OZI22VKJSO7J5OE3P56ICCQO2PTGTZXDWOMZOL2RXD63ERF47",
  },
} as const;