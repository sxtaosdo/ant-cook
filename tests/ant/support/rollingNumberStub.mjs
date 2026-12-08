// View tests that isolate layout/model behavior only need the logical label projection.
// The real Cocos component and its timing are exercised in ant-rolling-number.test.mjs.
export const RollingNumber = { write(label, value, { format = String } = {}) { label.string = format(value); } };
