import { PrutahAdapter, type PrutahOptions } from "./prutah.ts";

export class TivTaamAdapter extends PrutahAdapter {
  constructor(options: PrutahOptions = {}) {
    super(
      {
        id: "tiv-taam",
        origin: "https://www.tivtaam.co.il",
        retailerId: "1062",
      },
      options,
    );
  }
}
