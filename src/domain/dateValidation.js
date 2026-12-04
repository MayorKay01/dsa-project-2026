import { DomainError } from "./errors.js";

export function parseIsoDate(value, fieldName, allowDateOnly = true) {
  const pattern =
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(?:Z|([+-])(\d{2}):(\d{2}))?)?$/;

  if (typeof value !== "string" || !value.trim()) {
    throw new DomainError(
      "VALIDATION",
      `${fieldName} must be a valid ISO date`,
    );
  }

  const match = pattern.exec(value);

  if (!match || (!allowDateOnly && !value.includes("T"))) {
    throw new DomainError(
      "VALIDATION",
      `${fieldName} must be a valid ISO date`,
    );
  }

  const [
    ,
    yearText,
    monthText,
    dayText,
    hourText,
    minuteText,
    secondText,
    ,
    ,
    offsetHourText,
    offsetMinuteText,
  ] = match;

  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);

  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1]
  ) {
    throw new DomainError(
      "VALIDATION",
      `${fieldName} must be a valid ISO date`,
    );
  }

  if (hourText !== undefined) {
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = secondText === undefined ? 0 : Number(secondText);

    if (hour > 23 || minute > 59 || second > 59) {
      throw new DomainError(
        "VALIDATION",
        `${fieldName} must be a valid ISO date`,
      );
    }
  }

  if (offsetHourText !== undefined) {
    if (Number(offsetHourText) > 23 || Number(offsetMinuteText) > 59) {
      throw new DomainError(
        "VALIDATION",
        `${fieldName} must be a valid ISO date`,
      );
    }
  }

  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) {
    throw new DomainError(
      "VALIDATION",
      `${fieldName} must be a valid ISO date`,
    );
  }

  return timestamp;
}
