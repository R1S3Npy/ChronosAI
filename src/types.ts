/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export interface TimeSlot {
  id: string;
  title: string;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  day: DayOfWeek;
  isFixed: boolean;
  category: 'School' | 'Leisure' | 'Task' | 'Routine';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}
