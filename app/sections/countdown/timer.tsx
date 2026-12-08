import {
  createSchema,
  type WeaverseComponentProps,
  useTranslation,
} from "@weaverse/hydrogen/react-router";
import type { CSSProperties } from "react";
import { useEffect, useState } from "react";

const ONE_SEC = 1000;
const ONE_MIN = ONE_SEC * 60;
const ONE_HOUR = ONE_MIN * 60;
const ONE_DAY = ONE_HOUR * 24;

export interface RemainingTime {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function calculateRemainingTime(endTime: number): RemainingTime {
  const now = Date.now();
  const diff = endTime - now;
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  return {
    days: Math.floor(diff / ONE_DAY),
    hours: Math.floor((diff % ONE_DAY) / ONE_HOUR),
    minutes: Math.floor((diff % ONE_HOUR) / ONE_MIN),
    seconds: Math.floor((diff % ONE_MIN) / ONE_SEC),
  };
}

interface CountDownTimerData {
  textColor: string;
  endTime: number;
  ref?: React.Ref<HTMLDivElement>;
}

function CountdownTimer(props: CountDownTimerData & WeaverseComponentProps) {
  const { t } = useTranslation();
  const { textColor, endTime, ref, ...rest } = props;
  // `calculateRemainingTime` reads the clock at render, so seeding state
  // with it made the server and client disagree whenever a second ticked
  // between them — a text mismatch React answers by throwing away the
  // server tree and re-rendering the whole page. Seed empty instead: both
  // sides render the zeros, and the effect fills the real digits in on
  // mount.
  const [remainingTime, setRemainingTime] = useState<RemainingTime | null>(
    null,
  );

  useEffect(() => {
    setRemainingTime(calculateRemainingTime(endTime));
    const intervalId = setInterval(() => {
      const updatedTimeRemaining = calculateRemainingTime(endTime);
      setRemainingTime(updatedTimeRemaining);
      if (
        updatedTimeRemaining.days <= 0 &&
        updatedTimeRemaining.hours <= 0 &&
        updatedTimeRemaining.minutes <= 0 &&
        updatedTimeRemaining.seconds <= 0
      ) {
        clearInterval(intervalId);
      }
    }, 1000);

    return () => clearInterval(intervalId);
  }, [endTime]);

  const timerStyle: CSSProperties = {
    "--timer-color": textColor,
  } as CSSProperties;

  // Two things used to shift the row as the clock ran: proportional digits,
  // where "1" is narrower than "0", and the step from one digit to two.
  // `tabular-nums` fixes the first. For the second, an invisible "00" shares
  // the grid cell with the value, so the cell is always as wide as two digits
  // measured in the real font at the real size — no unit guessing, and a
  // three-digit day count still grows on its own.
  return (
    <div
      ref={ref}
      {...rest}
      className="countdown--timer flex py-3 text-(--timer-color) tabular-nums sm:py-0"
      data-motion="fade-up"
      style={timerStyle}
    >
      <div className="space-y-1">
        <div className="flex items-center font-medium text-4xl leading-tight md:text-5xl">
          <div className="grid px-6 text-center">
            <span aria-hidden className="invisible col-start-1 row-start-1">
              00
            </span>
            <span className="col-start-1 row-start-1">
              {remainingTime?.days || 0}
            </span>
          </div>
          <div className="h-6 border-(--timer-color) border-r" />
        </div>
        <div className="text-center text-sm capitalize md:text-base">
          {t("countdown.days")}
        </div>
      </div>
      <div className="space-y-1">
        <div className="flex items-center font-medium text-4xl leading-tight md:text-5xl">
          <div className="grid px-6 text-center">
            <span aria-hidden className="invisible col-start-1 row-start-1">
              00
            </span>
            <span className="col-start-1 row-start-1">
              {remainingTime?.hours || 0}
            </span>
          </div>
          <div className="h-6 border-(--timer-color) border-r" />
        </div>
        <div className="text-center text-sm capitalize md:text-base">
          {t("countdown.hours")}
        </div>
      </div>
      <div className="space-y-1">
        <div className="flex items-center font-medium text-4xl leading-tight md:text-5xl">
          <div className="grid px-6 text-center">
            <span aria-hidden className="invisible col-start-1 row-start-1">
              00
            </span>
            <span className="col-start-1 row-start-1">
              {remainingTime?.minutes || 0}
            </span>
          </div>
          <div className="h-6 border-(--timer-color) border-r" />
        </div>
        <div className="text-center text-sm capitalize md:text-base">
          {t("countdown.minutes")}
        </div>
      </div>
      <div className="space-y-1">
        <div className="flex items-center font-medium text-4xl leading-tight md:text-5xl">
          <div className="grid px-6 text-center">
            <span aria-hidden className="invisible col-start-1 row-start-1">
              00
            </span>
            <span className="col-start-1 row-start-1">
              {remainingTime?.seconds || 0}
            </span>
          </div>
        </div>
        <div className="text-center text-sm capitalize md:text-base">
          {t("countdown.seconds")}
        </div>
      </div>
    </div>
  );
}

export default CountdownTimer;

const tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 1);

export const schema = createSchema({
  type: "countdown--timer",
  title: "Timer",
  settings: [
    {
      group: "Timer",
      inputs: [
        {
          type: "datepicker",
          label: "End time",
          name: "endTime",
          defaultValue: tomorrow.getTime(),
        },
        {
          type: "color",
          name: "textColor",
          label: "Text color",
        },
      ],
    },
  ],
});
