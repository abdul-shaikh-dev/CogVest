import { fireEvent, render } from "@testing-library/react-native";

import type { SavingsGoalInput } from "@/src/store";
import { createEpfReportingFixture, epfReportingDate } from "@/src/testing/epfReportingFixture";

import { buildGoalInput, goalDraftFrom } from "../goalForm";
import { GoalScreen } from "../GoalScreen";
import { GoalsSection } from "../GoalsSection";

const now = epfReportingDate;
// Synthetic: ₹12,000 a year at 4% is an FI number of ₹3,00,000; the fixture portfolio is ₹2,00,000.
const fire: SavingsGoalInput = {
  assumedAnnualReturnPct: 12,
  fire: { inflationPct: 0, withdrawalRatePct: 4, yearlyPayoutInr: 12_000 },
  id: "goal-fire",
  name: "Financial independence",
  scope: { kind: "portfolio" },
};

describe("FIRE goal screen (#916)", () => {
  it("creates a FIRE goal from the editor, storing assumptions and no target amount or date", async () => {
    const store = createEpfReportingFixture();
    const onBack = jest.fn();
    const screen = await render(<GoalScreen now={now} onBack={onBack} store={store} />);

    await fireEvent.press(screen.getByTestId("goal-kind-picker"));
    await fireEvent.press(screen.getByTestId("goal-kind-fire"));
    expect(screen.queryByTestId("goal-target-amount")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("goal-name"), "Financial independence");
    await fireEvent.changeText(screen.getByTestId("goal-fire-payout"), "12000");
    await fireEvent.changeText(screen.getByTestId("goal-fire-withdrawal"), "0.5");
    await fireEvent.changeText(screen.getByTestId("goal-fire-inflation"), "6");
    await fireEvent.changeText(screen.getByTestId("goal-return"), "12");
    await fireEvent.press(screen.getByTestId("goal-save"));
    expect(screen.getByText("Enter a withdrawal rate from 1% to 10%.")).toBeTruthy();
    expect(store.getState().savingsGoals).toEqual([]);

    await fireEvent.changeText(screen.getByTestId("goal-fire-withdrawal"), "4");
    await fireEvent.press(screen.getByTestId("goal-save"));

    expect(onBack).toHaveBeenCalled();
    const [saved] = store.getState().savingsGoals;
    expect(saved).toMatchObject({ assumedAnnualReturnPct: 12, fire: { inflationPct: 6, withdrawalRatePct: 4, yearlyPayoutInr: 12_000 } });
    expect(saved).not.toHaveProperty("targetAmountInr");
    expect(saved).not.toHaveProperty("targetDate");
  });

  it("leads with the verdict and keeps the workings, with each amount's rupees, behind a disclosure", async () => {
    const store = createEpfReportingFixture();
    store.getState().saveSavingsGoal({ ...fire, fire: { ...fire.fire, inflationPct: 6 }, targetDate: "2030-10-05" });
    const screen = await render(<GoalScreen goalId="goal-fire" now={now} onBack={jest.fn()} store={store} />);

    expect(screen.getByTestId("goal-summary-target")).toHaveTextContent(/^₹3(\.00)?L$/u);
    expect(screen.getByText("FI number, in today's ₹")).toBeTruthy();
    expect(screen.getByTestId("goal-summary-reached")).toHaveTextContent("66.67% of your FI number reached");
    // No month-end history: no pace to judge, so it leads with what's needed.
    expect(screen.getByTestId("goal-summary-status")).toHaveTextContent(/^About ₹[\d,]+00 a month needed by 05 Oct 2030$/u);
    expect(screen.queryByTestId("goal-fi-then")).toBeNull();

    await fireEvent.press(screen.getByTestId("goal-workings-toggle"));
    // One for the target date, one for when the pace gets there.
    expect(screen.getAllByText(/^FI number in \w+ 20\d\d$/u)).toHaveLength(2);
    expect(screen.getByTestId("goal-fi-then")).toHaveTextContent(/^₹[\d.]+L$/u);
    expect(screen.getByTestId("goal-fi-addition")).toHaveTextContent(/at least 3 months of saved month-end records/u);
    expect(screen.getByText("FI number in Oct 2030")).toBeTruthy();
    expect(screen.getByText(/^Future FI numbers are in that year's rupees, with your inflation figure; today's is ₹3(\.00)?L\.$/u)).toBeTruthy();
    // ₹2,00,000 x 1.12^4 = ₹3.15L falls short of ₹3,00,000 x 1.06^4 = ₹3.79L.
    expect(screen.getByTestId("goal-fi-coast")).toHaveTextContent("Falls short by Oct 2030");
    expect(screen.getByTestId("goal-fi-assumptions")).toHaveTextContent("₹12K a year, today's ₹");
    expect(screen.getByText("4% · 6% · 12%")).toBeTruthy();
    expect(screen.getByTestId("goal-fi-locked")).toBeTruthy();
  });

  it("hides every amount when values are masked, keeping percentages and dates", async () => {
    const store = createEpfReportingFixture();
    store.getState().saveSavingsGoal({ ...fire, targetDate: "2036-10-05" });
    store.getState().updatePreferences({ maskWealthValues: true });
    const screen = await render(<GoalScreen goalId="goal-fire" now={now} onBack={jest.fn()} store={store} />);

    expect(screen.getByTestId("goal-summary-target").props.accessibilityLabel).toBe("Amount hidden");
    expect(screen.getByTestId("goal-summary-value").props.accessibilityLabel).toBe("Amount hidden");
    expect(screen.getByTestId("goal-summary-reached")).toHaveTextContent("66.67% of your FI number reached");
    await fireEvent.press(screen.getByTestId("goal-workings-toggle"));
    expect(screen.getByTestId("goal-fi-assumptions")).toHaveTextContent(/^₹•+ a year, today's ₹$/u);
    expect(screen.queryByText(/₹\d/u)).toBeNull();
  });

  it("uses growth alone for chosen holdings and accounts, and says why", async () => {
    const store = createEpfReportingFixture();
    store.getState().saveSavingsGoal({ ...fire, scope: { assetIds: ["debt"], epfAccountIds: [], includeCash: false, kind: "selected", ppfAccountIds: [] } });
    const screen = await render(<GoalScreen goalId="goal-fire" now={now} onBack={jest.fn()} store={store} />);

    await fireEvent.press(screen.getByTestId("goal-workings-toggle"));
    expect(screen.getByTestId("goal-fi-addition")).toHaveTextContent(/records can't say which holding new money went to/u);
    expect(screen.queryByTestId("goal-fi-locked")).toBeNull();
  });
});

describe("FIRE goals on Progress (#916)", () => {
  it("shows the FI number in today's rupees and years to FI, beside amount goals", async () => {
    const store = createEpfReportingFixture();
    store.getState().saveSavingsGoal(fire);
    const screen = await render(<GoalsSection now={now} onOpenGoal={jest.fn()} store={store} />);

    expect(screen.getByTestId("goal-reached-goal-fire")).toHaveTextContent("66.67% of your FI number reached");
    // ₹2,00,000 x 1.12^(n/12) first reaches ₹3,00,000 at n = 43 months: May 2030.
    expect(screen.getByTestId("goal-status-goal-fire")).toHaveTextContent("Around May 2030 from growth alone");
    expect(screen.getByText("FI number, in today's ₹")).toBeTruthy();
  });
});

describe("FIRE goal form (#916)", () => {
  it("keeps the kind and the assumptions when editing, and allows no date", () => {
    const draft = goalDraftFrom({ ...fire, createdAt: "", updatedAt: "" });
    expect(draft).toMatchObject({ inflation: "0", kind: "fire", targetAmount: "", targetDate: "", withdrawalRate: "4", yearlyPayout: "12000" });
    expect(buildGoalInput(draft, { id: "goal-fire", today: "2026-10-05" })).toEqual({ input: fire, ok: true });
  });
});
