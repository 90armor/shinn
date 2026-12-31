import { expect, it } from "vitest";
import { isInAppBrowser } from "./inAppBrowser";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 9";
const CHROME = "AppleWebKit/537.36 (KHTML, like Gecko)";

it.each([
  ["Messenger, iPhone", `${IPHONE} Mobile/15E148 [FBAN/MessengerForiOS]`],
  [
    "Messenger with Safari's name, Android",
    `${ANDROID}) ${CHROME} Chrome/146.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/500]`,
  ],
  [
    "a web view, Android",
    `${ANDROID}; wv) ${CHROME} Version/4.0 Chrome/146.0 Mobile Safari/537.36`,
  ],
  ["a web view, iPhone", `${IPHONE} Mobile/15E148`],
])("is an app's browser: %s", (_name, userAgent) => {
  expect(isInAppBrowser(userAgent, false)).toBe(true);
});

it.each([
  ["Safari", `${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`],
  ["Chrome, iPhone", `${IPHONE} CriOS/146.0 Mobile/15E148 Safari/604.1`],
  [
    "Chrome, Android",
    `${ANDROID}) ${CHROME} Chrome/146.0 Mobile Safari/537.36`,
  ],
  [
    "Safari, Mac",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
  ],
])("is a browser: %s", (_name, userAgent) => {
  expect(isInAppBrowser(userAgent, false)).toBe(false);
});

it("is no app's browser on the iPhone's home screen", () => {
  expect(isInAppBrowser(`${IPHONE} Mobile/15E148`, true)).toBe(false);
});
