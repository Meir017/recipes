import { PrutahAdapter, type PrutahOptions } from "./prutah.ts";

export class KeshetTeamimAdapter extends PrutahAdapter {
  constructor(options: PrutahOptions = {}) {
    super(
      {
        id: "keshet-teamim",
        origin: "https://www.keshet-teamim.co.il",
        retailerId: "1219",
      },
      options,
    );
  }
}
