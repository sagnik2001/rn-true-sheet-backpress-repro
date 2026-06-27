# Repro: `handleBackPress` throws "Could not get native view tag" (Android)

Minimal reproduction for a **non-fatal crash** in
[`@lodev09/react-native-true-sheet`](https://github.com/lodev09/react-native-true-sheet)
on Android (New Architecture / Fabric):

```
Error: Could not get native view tag
   at get handle (TrueSheet.tsx)
   at handleBackPress (TrueSheet.tsx)
   at emit (hardwareBackPress)   // RN BackHandler
```

## Why no Snack / CodeSandbox / StackBlitz

`react-native-true-sheet@3.x` is a **native module that requires the New
Architecture**, so it cannot run in any web sandbox. This is the minimal
runnable form: a single `App.tsx` you drop into a fresh New-Arch RN app (or into
the library's own `example/` app).

## Environment where it was observed

- `@lodev09/react-native-true-sheet`: **3.10.0** (the offending code is also on `main`)
- React Native: 0.83.1, **New Architecture (Fabric) enabled**
- Platform: **Android only**
- Reproduces far more easily on low-end devices (seen on a Redmi 9A / `M2006C3MII`, Helio G25)

## Root cause

The hardware-back subscription (added in #580) is installed in `onDidPresent`
and only removed in `onDidDismiss` / `componentWillUnmount`. When the sheet's
host screen is detached by navigation (react-native-screens) **while the sheet
is still presented**, there is a window where:

- `isPresented` and `isSheetVisible` are still `true`, so `handleBackPress` does
  **not** early-return, **and**
- `findNodeHandle(this.nativeRef.current)` returns `null`

so the `get handle()` getter throws:

```ts
private get handle(): number {
  const nodeHandle = findNodeHandle(this.nativeRef.current);
  if (nodeHandle == null || nodeHandle === -1) {
    throw new Error('Could not get native view tag'); // <-- from BackHandler callback
  }
  return nodeHandle;
}

private handleBackPress(): boolean {
  if (!this.isPresented || !this.isSheetVisible) return false;
  TrueSheetModule?.handleBackPress(this.handle); // <-- reads the throwing getter
  return this.props.onBackPress?.() ?? true;
}
```

The throw escapes into RN's `BackHandler` emit, so it surfaces as a **non-fatal**
in crash reporting and the back press silently no-ops.

## Steps to reproduce

It is a timing race — easiest on a slow device or a CPU-throttled emulator.

1. `App` boots on the **Home** screen → tap **"Go to Sheet screen"**.
2. The sheet auto-presents on mount.
3. Tap **"Navigate Home (do NOT dismiss)"** — this detaches the host screen
   while the sheet is still presented.
4. **Immediately spam the hardware BACK button.**
5. The back press that lands after the native view is detached throws
   `Could not get native view tag` (visible in `adb logcat` / your crash
   reporter as a non-fatal).

## How to run

This file is meant to be dropped into a fresh New-Arch RN app:

```sh
npx @react-native-community/cli@latest init TrueSheetRepro   # RN 0.83.x, New Arch on by default
cd TrueSheetRepro
yarn add @lodev09/react-native-true-sheet @react-navigation/native \
         @react-navigation/native-stack react-native-screens \
         react-native-safe-area-context react-native-gesture-handler
# replace App.tsx with the one in this repo
cd android && ./gradlew clean && cd ..
yarn android
```

(Or copy `App.tsx` into the library's own `example/` app, which is already wired
for New Arch.)

## Expected vs actual

- **Expected:** a hardware back press arriving after the native view is gone is a
  safe no-op.
- **Actual:** `handleBackPress` throws `Could not get native view tag`.

## Proposed fix

Guard `handleBackPress` so a missing native tag returns `false` instead of
letting the getter throw. See [`proposed-fix.patch`](./proposed-fix.patch).
