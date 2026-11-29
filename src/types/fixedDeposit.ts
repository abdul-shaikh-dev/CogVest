/** How a fixed deposit ended: at maturity, or closed early. */
export type FixedDepositClosure = {
  kind: "matured" | "early";
  /** Calendar date the money was received. */
  date: string;
  /** INR actually received, as confirmed by the user. */
  amountReceived: number;
  /** True when the amount was paid into Cash (an owned Cash addition). */
  toCash: boolean;
};

/**
 * A cumulative fixed deposit (#763). Interest is paid at maturity, so its
 * value accrues from the principal to the receipt's maturity amount. See
 * docs/roadmap/fixed-deposits-contract.md.
 */
export type FixedDeposit = {
  id: string;
  nickname: string;
  institution: string;
  /** INR deposited. */
  principal: number;
  /** INR payable at maturity, from the bank receipt. */
  maturityAmount: number;
  startDate: string;
  maturityDate: string;
  /** Shown only; never used to value the deposit. */
  ratePercent?: number;
  /** True when a Cash withdrawal on the start date paid for it. */
  fundedFromCash: boolean;
  closure?: FixedDepositClosure;
  notes?: string;
  createdAt: string;
};
