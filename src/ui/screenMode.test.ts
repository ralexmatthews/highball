import { describe, expect, it } from "vitest";
import {
  canFullscreen,
  isIPhone,
  screenOffer,
  type ScreenEnv,
} from "./screenMode.ts";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1";
// iPadOS Safari asks for the desktop site and looks like a Mac.
const IPAD =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

const env = (over: Partial<ScreenEnv>): ScreenEnv => ({
  userAgent: ANDROID,
  installed: false,
  fullscreenApi: true,
  coarsePointer: true,
  ...over,
});

describe("isIPhone", () => {
  it("matches iPhone browsers but not iPad or Android", () => {
    expect(isIPhone(IPHONE)).toBe(true);
    expect(isIPhone(IPHONE_CHROME)).toBe(true);
    expect(isIPhone(IPAD)).toBe(false);
    expect(isIPhone(ANDROID)).toBe(false);
  });
});

describe("screenOffer", () => {
  it("asks iPhones to add the game to the home screen", () => {
    expect(screenOffer(env({ userAgent: IPHONE, fullscreenApi: false }))).toBe(
      "install",
    );
    expect(
      screenOffer(env({ userAgent: IPHONE_CHROME, fullscreenApi: false })),
    ).toBe("install");
  });

  it("still asks iPhones to install when the API claims to be enabled", () => {
    expect(screenOffer(env({ userAgent: IPHONE, fullscreenApi: true }))).toBe(
      "install",
    );
  });

  it("offers full screen on Android and iPad", () => {
    expect(screenOffer(env({}))).toBe("fullscreen");
    expect(screenOffer(env({ userAgent: IPAD }))).toBe("fullscreen");
  });

  it("offers nothing once installed", () => {
    expect(screenOffer(env({ installed: true }))).toBeNull();
    expect(screenOffer(env({ userAgent: IPHONE, installed: true }))).toBeNull();
  });

  it("offers nothing on a mouse-driven desktop", () => {
    expect(screenOffer(env({ coarsePointer: false }))).toBeNull();
  });

  it("offers nothing when there's no way to go full screen", () => {
    expect(screenOffer(env({ fullscreenApi: false }))).toBeNull();
  });
});

describe("canFullscreen", () => {
  it("is true wherever the API works, desktops included", () => {
    expect(canFullscreen(env({}))).toBe(true);
    expect(canFullscreen(env({ coarsePointer: false }))).toBe(true);
  });

  it("is false on iPhone, when installed, or without the API", () => {
    expect(canFullscreen(env({ userAgent: IPHONE }))).toBe(false);
    expect(canFullscreen(env({ installed: true }))).toBe(false);
    expect(canFullscreen(env({ fullscreenApi: false }))).toBe(false);
  });
});
