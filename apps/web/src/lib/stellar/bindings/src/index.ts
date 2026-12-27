export { Client } from "./client.js";
export * from "./types.js";

export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CC2HJ6I4VGA5XX434CZPYU5NG7W53XPIJTSRWCZ52VHNBWOWDTDRWX5L",
  },
} as const;