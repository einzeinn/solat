import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { scheduleAdzan } from './prayer';

const TASK = 'perpanjang-jadwal-adzan';

// Harus di level global supaya terdaftar saat app dibangunkan sistem.
TaskManager.defineTask(TASK, async () => {
  try {
    const place = JSON.parse(await AsyncStorage.getItem('place'));
    if (place) await scheduleAdzan(place);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export const registerBackground = () =>
  BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 60 * 12 }); // menit
