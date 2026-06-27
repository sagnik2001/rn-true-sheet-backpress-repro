/**
 * Minimal repro for:
 *   Android: `handleBackPress` throws "Could not get native view tag"
 *   on hardware back during sheet teardown (race)
 *
 * Library: @lodev09/react-native-true-sheet (3.10.0, also present on main)
 * Platform: Android only, New Architecture (Fabric) enabled
 *
 * --- The race ---
 * The hardware back subscription is added in `onDidPresent` and only removed
 * in `onDidDismiss` / `componentWillUnmount`. When the sheet's HOST SCREEN is
 * detached by navigation (react-native-screens) while the sheet is still
 * presented, there is a window where:
 *   - `isPresented` && `isSheetVisible` are still true  -> handleBackPress does
 *     NOT early-return, and
 *   - `findNodeHandle(this.nativeRef.current)` returns null  -> the `get handle()`
 *     getter throws `Error: Could not get native view tag`.
 * The throw escapes into RN's BackHandler emit and is reported as a NON-FATAL.
 *
 * See README.md for exact steps. Easier to hit on a slow device / throttled
 * emulator, where the detach window is wider.
 */
import React, {useEffect, useRef} from 'react';
import {Button, StyleSheet, Text, View} from 'react-native';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {TrueSheet} from '@lodev09/react-native-true-sheet';

const Stack = createNativeStackNavigator();

function HomeScreen({navigation}: any) {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Home</Text>
      <Button
        title="Go to Sheet screen"
        onPress={() => navigation.navigate('SheetScreen')}
      />
    </View>
  );
}

function SheetScreen({navigation}: any) {
  const sheet = useRef<TrueSheet>(null);

  // Present the sheet as soon as the screen mounts.
  useEffect(() => {
    const t = setTimeout(() => sheet.current?.present(), 300);
    return () => clearTimeout(t);
  }, []);

  return (
    <View style={styles.center}>
      <Text style={styles.title}>Sheet screen</Text>

      {/*
        Navigate AWAY without dismissing the sheet first. This detaches the
        host screen (and the sheet's native view) while the TrueSheet JS
        instance + its hardwareBackPress subscription are still alive and
        isPresented is still true.
        After tapping this, IMMEDIATELY hammer the hardware BACK button.
      */}
      <Button
        title="Navigate Home (do NOT dismiss) — then spam BACK"
        onPress={() => navigation.navigate('Home')}
      />

      <TrueSheet ref={sheet} detents={['medium', 'large']} cornerRadius={16}>
        <View style={styles.sheetContent}>
          <Text style={styles.title}>I am a sheet</Text>
          <Text style={styles.muted}>
            Tap "Navigate Home" above, then immediately spam the hardware back
            button. On a slow device the back press lands after the native view
            is detached -&gt; "Could not get native view tag".
          </Text>
          <Button
            title="Navigate Home from inside sheet (no dismiss)"
            onPress={() => navigation.navigate('Home')}
          />
        </View>
      </TrueSheet>
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={styles.flex}>
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="SheetScreen" component={SheetScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16},
  sheetContent: {padding: 24, gap: 16},
  title: {fontSize: 20, fontWeight: '600'},
  muted: {opacity: 0.7, textAlign: 'center'},
});
