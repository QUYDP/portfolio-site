const scenarios = {
  same: {
    values: [2, 12, 2400],
    explanation: "The replay produces identical totals. The team can verify that a replay leaves the approved dataset unchanged."
  },
  amount: {
    values: [2, 12, 2000],
    explanation: "The same periods and line count conceal an amount variance. Keep serving the approved report until Accounting reconciles the changed scope."
  },
  period: {
    values: [1, 7, 1400],
    explanation: "A covered period is missing. Keep the approved release and check the export range and filters."
  }
};

const expected = scenarios.same.values;
const valueFields = ["periods", "rows", "amount"].map((id) => document.getElementById(id));
const basic = document.getElementById("basic");
const strict = document.getElementById("strict");
const decision = document.getElementById("decision");
const buttons = Array.from(document.querySelectorAll("[data-scenario]"));
const format = new Intl.NumberFormat("en");

function selectScenario(button) {
  const { values, explanation } = scenarios[button.dataset.scenario];
  const [periods, rows, amount] = values;
  const basicPass = periods === expected[0] && rows === expected[1];
  const strictPass = basicPass && amount === expected[2];

  buttons.forEach((option) => option.setAttribute("aria-pressed", String(option === button)));
  valueFields.forEach((field, index) => { field.textContent = format.format(values[index]); });
  basic.textContent = basicPass ? "Pass" : "Hold";
  strict.textContent = strictPass ? "Pass" : "Hold";
  decision.textContent = explanation;
}

buttons.forEach((button) => button.addEventListener("click", () => selectScenario(button)));
