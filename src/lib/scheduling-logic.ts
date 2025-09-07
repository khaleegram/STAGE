
'use server';
import { z } from 'zod';
import type { GenerateExamTimetableInput, GenerateExamTimetableOutput } from '@/ai/flows/generate-exam-timetable';

// Deterministic Scheduler Types
type CourseDet = GenerateExamTimetableInput['courses'][number];
type VenueDet = GenerateExamTimetableInput['venues'][number];
type StaffDet = GenerateExamTimetableInput['staff'][number];
type DaySlotsDet = GenerateExamTimetableInput['timeSlots'][number];

interface ScheduledExamLocal {
  course_code: string;
  date: string;
  time: string;
  venue_codes: string[];
  invigilator_ids: string[]; // staff IDs
}
interface UnscheduledLocal { 
  course_code: string;
  reason: string;
  details?: Record<string, any>;
}

function requiredInvigilatorsForWritten(student_count: number) {
  return Math.max(2, Math.floor(student_count / 40) + 1);
}
const CBT_INVIGILATORS = 6;

// The main deterministic scheduler function.
export function deterministicSchedule(input: GenerateExamTimetableInput): GenerateExamTimetableOutput {
  const courses: CourseDet[] = input.courses;
  const venues: VenueDet[] = input.venues;
  const staff: StaffDet[] = input.staff;
  const timeSlots: DaySlotsDet[] = input.timeSlots;

  const writtenVenues = venues.filter(v => v.venue_type === 'Written').sort((a, b) => a.capacity - b.capacity);
  const cbtVenues = venues.filter(v => v.venue_type === 'CBT').sort((a, b) => b.capacity - a.capacity);

  const days = timeSlots.map(d => ({ day: d.day, slots: d.slots.map(s => ({ time: s.time, type: s.type })) }));
  if (days.length === 0) {
    return {
      scheduled_exams: [],
      unscheduled_exams: courses.map(c => ({ course_code: c.course_code, reason: 'No days/time slots provided' })),
      conflicts: [],
      summary_report: 'No time slots were provided to schedule exams.',
    };
  }

  const venueUsage = new Set<string>();
  const staffSchedule: Record<string, Record<string, Set<number>>> = {};
  for (const s of staff) staffSchedule[s.id] = {};
  const programDayMap: Record<string, Set<string>> = {};

  const venueUsageKey = (day: string, time: string, vid: string) => `${day}|${time}|${vid}`;

  function staffTotalAssigned(staffId: string) {
    const daysMap = staffSchedule[staffId] || {};
    let count = 0;
    for (const d in daysMap) count += daysMap[d].size;
    return count;
  }

  function findInvigilators(needed: number, day: string, slotIndex: number): StaffDet[] | null {
    const candidates = staff.filter(s => {
      const daySched = staffSchedule[s.id]?.[day];
      if (!daySched) return true; // Not scheduled at all on this day, so available
      if (daySched.has(slotIndex)) return false; // Busy in this exact slot
      
      const daySlots = Array.from(daySched).sort((a, b) => a - b);
      let consecutiveCount = 0;
      let maxConsecutive = 0;
      for (let i = 0; i < daySlots.length; i++) {
        if (i > 0 && daySlots[i] === daySlots[i-1] + 1) {
            consecutiveCount++;
        } else {
            consecutiveCount = 1;
        }
        maxConsecutive = Math.max(maxConsecutive, consecutiveCount);
      }
      
      // Check if adding the current slot would create a >2 consecutive block
      if(daySched.has(slotIndex - 1) && daySched.has(slotIndex - 2)) return false;
      if(daySched.has(slotIndex + 1) && daySched.has(slotIndex + 2)) return false;
      if(daySched.has(slotIndex - 1) && daySched.has(slotIndex + 1)) return false;

      return true;
    });

    if (candidates.length < needed) return null;
    candidates.sort((a, b) => staffTotalAssigned(a.id) - staffTotalAssigned(b.id));
    return candidates.slice(0, needed);
  }

  function packCBTVenuesForCourseAtSlot(course: CourseDet, day: string, time: string): VenueDet[] | null {
    const free = cbtVenues.filter(v => !venueUsage.has(venueUsageKey(day, time, v.id)));
    let sum = 0;
    const chosen: VenueDet[] = [];
    for (const v of free) {
      chosen.push(v);
      sum += v.capacity;
      if (sum >= course.student_count) break;
    }
    if (sum < course.student_count) return null;
    return chosen;
  }

  const scheduled: ScheduledExamLocal[] = [];
  let unscheduled: UnscheduledLocal[] = [];
  let conflicts: { program: string; date: string; reason: string, course_code: string }[] = [];

  const sortedCourses = [...courses].sort((a, b) => {
    if (a.exam_type === 'CBT' && b.exam_type !== 'CBT') return -1;
    if (a.exam_type !== 'CBT' && b.exam_type === 'CBT') return 1;
    return b.student_count - a.student_count;
  });
  
  function canPlaceCourseAt(course: CourseDet, day: string, slotIndex: number, allowProgramCollision=false) {
    const dayData = days.find(d => d.day === day);
    if (!dayData) return { ok: false, reason: 'internal_error_day_not_found'};
    const slot = dayData.slots[slotIndex];
    if (!slot) return { ok: false, reason: 'internal_error_slot_not_found'};
    
    if (!allowProgramCollision) {
      for (const p of course.offeringPrograms) {
        if (programDayMap[p] && programDayMap[p].has(day)) {
          return { ok: false, reason: 'program_collision' };
        }
      }
    }
    if (course.exam_type === 'Written') {
      const candidate = writtenVenues.find(v => v.capacity >= course.student_count && !venueUsage.has(venueUsageKey(day, slot.time, v.id)));
      if (!candidate) return { ok: false, reason: 'no_written_venue' };
      const invCount = requiredInvigilatorsForWritten(course.student_count);
      const invs = findInvigilators(invCount, day, slotIndex);
      if (!invs) return { ok: false, reason: 'lack_invigilators' };
      return { ok: true, venueIds: [candidate.id], invs };
    } else {
      const chosen = packCBTVenuesForCourseAtSlot(course, day, slot.time);
      if (!chosen) return { ok: false, reason: 'insufficient_cbt_capacity' };
      const invs = findInvigilators(CBT_INVIGILATORS, day, slotIndex);
      if (!invs) return { ok: false, reason: 'lack_invigilators' };
      return { ok: true, venueIds: chosen.map(v => v.id), invs };
    }
  }

  function placeCourse(course: CourseDet, day: string, slotIndex: number, venueIds: string[], invs: StaffDet[]) {
    const dayData = days.find(d => d.day === day);
    if (!dayData) return;
    const slot = dayData.slots[slotIndex];
    if (!slot) return;

    for (const vid of venueIds) {
      venueUsage.add(venueUsageKey(day, slot.time, vid));
    }
    for (const s of invs) {
      staffSchedule[s.id] = staffSchedule[s.id] || {};
      staffSchedule[s.id][day] = staffSchedule[s.id][day] || new Set<number>();
      staffSchedule[s.id][day].add(slotIndex);
    }
    for (const p of course.offeringPrograms) {
      programDayMap[p] = programDayMap[p] || new Set<string>();
      programDayMap[p].add(day);
    }
    scheduled.push({
      course_code: course.course_code,
      date: day,
      time: slot.time,
      venue_codes: venueIds.map(vid => {
          const v = venues.find(x => x.id === vid);
          return v?.code || 'UNKNOWN';
      }),
      invigilator_ids: invs.map(x => x.id)
    });
  }
  
  // Pass 1: Strict scheduling
  let remainingCourses: CourseDet[] = [];
  for (const course of sortedCourses) {
    let placed = false;
    for (let d = 0; d < days.length; d++) {
      const day = days[d].day;
      for (let si = 0; si < days[d].slots.length; si++) {
        const attempt = canPlaceCourseAt(course, day, si, false);
        if (attempt.ok && attempt.venueIds && attempt.invs) {
          placeCourse(course, day, si, attempt.venueIds, attempt.invs);
          placed = true;
          break;
        }
      }
      if(placed) break;
    }
    if (!placed) {
        remainingCourses.push(course);
    }
  }
  
  // Pass 2: Relaxed scheduling (allow program collision)
  const finalUnscheduledCourses: CourseDet[] = [];
  for(const course of remainingCourses) {
      let placed = false;
      for (let d = 0; d < days.length; d++) {
        const day = days[d].day;
        for (let si = 0; si < days[d].slots.length; si++) {
            const attempt = canPlaceCourseAt(course, day, si, true);
            if (attempt.ok && attempt.venueIds && attempt.invs) {
                // Check for conflicts before placing
                course.offeringPrograms.forEach(p => {
                    if (programDayMap[p]?.has(day)) {
                       const conflictMsg = `Program/level ${p} has >1 exam on ${day} (forced for ${course.course_code})`;
                       conflicts.push({ program: p, date: day, reason: conflictMsg, course_code: course.course_code });
                    }
                });
                placeCourse(course, day, si, attempt.venueIds, attempt.invs);
                placed = true;
                break;
            }
        }
        if(placed) break;
    }
    if (!placed) {
        finalUnscheduledCourses.push(course);
    }
  }
  
  for (const course of finalUnscheduledCourses) {
      const reasonsCount: Record<string, number> = {};
      for (let d = 0; d < days.length; d++) {
        const day = days[d].day;
        for (let si = 0; si < days[d].slots.length; si++) {
          const probe = canPlaceCourseAt(course, day, si, true);
          if (!probe.ok) reasonsCount[probe.reason as string] = (reasonsCount[probe.reason as string] || 0) + 1;
        }
      }
      const sortedReasons = Object.entries(reasonsCount).sort((a,b) => b[1]-a[1]);
      const reason = sortedReasons.length ? sortedReasons[0][0] : 'unknown';
      const humanReason = reason === 'no_written_venue' ? 'No single written venue with required capacity available at any slot'
                      : reason === 'insufficient_cbt_capacity' ? 'Not enough total CBT capacity in any single slot'
                      : reason === 'lack_invigilators' ? 'Insufficient invigilators available without violating fatigue constraints'
                      : reason === 'program_collision' ? 'Would cause a same-day exam for same program/level (program collision)'
                      : 'No available slot/venue/invigilator respecting constraints';
      unscheduled.push({ course_code: course.course_code, reason: humanReason, details: { probeCounts: reasonsCount, student_count: course.student_count }});
  }

  const recommendations: any = {};
  if (unscheduled.length > 0) {
    let add_written = 0, total_cbt_deficit = 0, invigilator_deficit_est = 0;
    const maxWrittenCap = writtenVenues.length ? Math.max(...writtenVenues.map(v => v.capacity)) : 0;
    const maxCbtCap = cbtVenues.length ? Math.max(...cbtVenues.map(v => v.capacity)) : 250;
    const totalCbtCapacityPerSlot = cbtVenues.reduce((s, v) => s + v.capacity, 0);

    for (const u of unscheduled) {
      const c = courses.find(x => x.course_code === u.course_code);
      if (!c) continue;
      if (c.exam_type === 'Written') {
        if (maxWrittenCap < c.student_count) add_written++;
      } else {
        if (totalCbtCapacityPerSlot < c.student_count) total_cbt_deficit += (c.student_count - totalCbtCapacityPerSlot);
      }
      const neededInvs = c.exam_type === 'CBT' ? CBT_INVIGILATORS : requiredInvigilatorsForWritten(c.student_count);
      if (neededInvs > staff.length) invigilator_deficit_est = Math.max(invigilator_deficit_est, neededInvs - staff.length);
    }

    if (add_written > 0) recommendations.add_written_venues = add_written;
    if (total_cbt_deficit > 0) recommendations.add_cbt_venues = Math.ceil(total_cbt_deficit / maxCbtCap);
    if (invigilator_deficit_est > 0) recommendations.add_invigilators = invigilator_deficit_est;
    
    const slotsPerDay = days.length > 0 ? days[0].slots.length : 1;
    const totalVenues = venues.length;
    const estExamsPerDay = slotsPerDay * totalVenues;
    if (estExamsPerDay > 0) {
      const add_days = Math.ceil(unscheduled.length / estExamsPerDay);
      if (add_days > 0) recommendations.add_days = add_days;
    }

    const pCount: Record<string, number> = {};
    unscheduled.forEach(u => {
        const course = courses.find(c => c.course_code === u.course_code);
        if (course) course.offeringPrograms.forEach(p => pCount[p] = (pCount[p] || 0) + 1)
    });
    const topPrograms = Object.entries(pCount).sort((a,b)=>b[1]-a[1]).slice(0,3).map(x=>`${x[0]} (${x[1]} courses)`);
    const otherSuggestions: string[] = [];
    if (topPrograms.length) otherSuggestions.push(`Consider allowing up to 2 exams/day for: ${topPrograms.join(', ')}`);
    if (recommendations.add_cbt_venues) otherSuggestions.push(`Add at least ${recommendations.add_cbt_venues} CBT venue(s).`);
    if (recommendations.add_written_venues) otherSuggestions.push(`Add ${recommendations.add_written_venues} written venue(s).`);
    if (recommendations.add_invigilators) otherSuggestions.push(`Recruit at least ${recommendations.add_invigilators} more invigilators.`);
    if (otherSuggestions.length) recommendations.other_suggestions = otherSuggestions;
  }
  
  return {
    scheduled_exams: scheduled.map(s => ({
        ...s,
        invigilators: s.invigilator_ids.map(id => {
            const staffMember = staff.find(st => st.id === id);
            return staffMember?.name || 'Unknown Staff';
        })
    })),
    unscheduled_exams: unscheduled.map(u => ({ course_code: u.course_code, reason: u.reason })),
    conflicts: conflicts.length ? conflicts : undefined,
    recommendations: Object.keys(recommendations).length ? recommendations : undefined,
  };
}
