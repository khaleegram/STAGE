
'use server';

/**
 * @fileOverview AI agent for generating an optimized exam timetable using a hybrid rule-based and AI approach.
 *
 * - generateExamTimetable - A function that generates an exam timetable.
 * - GenerateExamTimetableInput - The input type for the generateExamTimetable function.
 * - GenerateExamTimetableOutput - The return type for the generateExamTimetable function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const CourseSchema = z.object({
  id: z.string(),
  course_code: z.string(),
  course_name: z.string(),
  exam_type: z.enum(['CBT', 'Written']),
  offeringPrograms: z.array(z.string()).describe('All programs and levels taking this course.'),
  student_count: z.number().describe('The number of students enrolled in this course.'),
});

const VenueSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  capacity: z.number(),
  venue_type: z.enum(['CBT', 'Written']),
});

const StaffSchema = z.object({
    id: z.string(),
    name: z.string(),
    collegeName: z.string().optional(),
    departmentName: z.string().optional(),
});

const TimeSlotSchema = z.object({
    time: z.string(),
    type: z.enum(['standard', 'overflow']),
});

const DailyTimeSlotsSchema = z.object({
    day: z.string().describe('The date in YYYY-MM-DD format.'),
    slots: z.array(TimeSlotSchema),
});


const GenerateExamTimetableInputSchema = z.object({
  courses: z.array(CourseSchema).describe('A list of all courses that need to be scheduled.'),
  venues: z.array(VenueSchema).describe('A list of all available venues.'),
  staff: z.array(StaffSchema).describe('A list of all available staff for invigilation.'),
  timeSlots: z.array(DailyTimeSlotsSchema).describe('The available days and time slots for the examination period.'),
  additionalConstraints: z
    .string()
    .optional()
    .describe('Any additional high-level constraints or preferences from the administrator.'),
});
export type GenerateExamTimetableInput = z.infer<typeof GenerateExamTimetableInputSchema>;

const ScheduledExamSchema = z.object({
    course_code: z.string(),
    date: z.string(),
    time: z.string(),
    venue_codes: z.array(z.string()),
    invigilators: z.array(z.string()),
});

const UnscheduledExamSchema = z.object({
    course_code: z.string(),
    reason: z.string(),
});

const ConflictSchema = z.object({
    program: z.string(),
    date: z.string(),
    reason: z.string(),
});

const RecommendationsSchema = z.object({
    add_days: z.number().optional().describe('The recommended number of additional days needed.'),
    add_cbt_venues: z.number().optional().describe('The recommended number of additional CBT venues needed.'),
    add_written_venues: z.number().optional().describe('The recommended number of additional written venues needed.'),
    add_invigilators: z.number().optional().describe('The recommended number of additional invigilators needed.'),
    other_suggestions: z.array(z.string()).optional().describe('Other text-based suggestions, like allowing multiple exams per day for specific programs.')
});

const GenerateExamTimetableOutputSchema = z.object({
  scheduled_exams: z.array(ScheduledExamSchema).describe('The list of successfully scheduled exams.'),
  unscheduled_exams: z.array(UnscheduledExamSchema).describe('A list of exams that could not be scheduled and the reason why.'),
  conflicts: z.array(ConflictSchema).optional().describe('A report of any scheduling conflicts or rule violations that were permitted to schedule all exams.'),
  summary_report: z.string().optional().describe('A natural language summary of the generation process, including key stats and decisions made.'),
  recommendations: RecommendationsSchema.optional().describe('Actionable recommendations if the timetable could not be fully generated.'),
});
export type GenerateExamTimetableOutput = z.infer<typeof GenerateExamTimetableOutputSchema>;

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
function deterministicSchedule(input: GenerateExamTimetableInput) {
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
      recommendations: { other_suggestions: ['No timeSlots provided'] },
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
      if (!daySched) return true;
      if (daySched.has(slotIndex) || daySched.has(slotIndex - 1) || daySched.has(slotIndex + 1)) {
        return false;
      }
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
  const unscheduled: UnscheduledLocal[] = [];
  let conflicts: { program: string; date: string; reason: string }[] = [];

  const sortedCourses = [...courses].sort((a,b) => b.student_count - a.student_count);
  const MAX_BACKTRACK_DEPTH = 2;

  function canPlaceCourseAt(course: CourseDet, day: string, slotIndex: number, allowProgramCollision=false) {
    const dayData = days.find(d => d.day === day);
    if (!dayData) throw new Error(`Day ${day} not found in time slot configuration.`);
    const slot = dayData.slots[slotIndex];
    if (!slot) throw new Error(`Slot index ${slotIndex} invalid for day ${day}.`);
    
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
    if (!dayData) throw new Error(`Day ${day} not found for placement.`);
    const slot = dayData.slots[slotIndex];
    if (!slot) throw new Error(`Slot index ${slotIndex} invalid for day ${day}.`);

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
          if (!v) throw new Error(`Venue with ID ${vid} not found during placement.`);
          return v.code;
      }),
      invigilator_ids: invs.map(x => x.id)
    });
  }

  function removeScheduledExam(course_code: string) {
    const idx = scheduled.findIndex(s => s.course_code === course_code);
    if (idx === -1) return false;
    const rec = scheduled[idx];
    
    rec.venue_codes.forEach(code => {
      // Find venue by code OR ID for robustness, as venue_codes might store IDs
      const venueObj = venues.find(v => v.code === code || v.id === code);
      if(venueObj) {
        venueUsage.delete(venueUsageKey(rec.date, rec.time, venueObj.id));
      } else {
        console.warn(`Could not find venue with code/ID ${code} to free up.`);
      }
    });

    const dayData = days.find(d => d.day === rec.date);
    if (!dayData) return false;
    const slotIndex = dayData.slots.findIndex(s => s.time === rec.time);
    if (slotIndex !== -1) {
        rec.invigilator_ids.forEach(invId => {
            const staffSched = staffSchedule[invId];
            if (staffSched && staffSched[rec.date]) {
                staffSched[rec.date].delete(slotIndex);
            }
        });
    }

    const courseDef = courses.find(c => c.course_code === course_code);
    if (courseDef) {
      courseDef.offeringPrograms.forEach(p => {
          const progDaySet = programDayMap[p];
          if (progDaySet) {
              progDaySet.delete(rec.date);
              if(progDaySet.size === 0) delete programDayMap[p];
          }
      });
    }

    scheduled.splice(idx, 1);
    return true;
  }

  function attemptPlaceWithBacktrack(course: CourseDet, depth: number = 0): boolean {
    for (let d = 0; d < days.length; d++) {
      const day = days[d].day;
      for (let si = 0; si < days[d].slots.length; si++) {
        const attempt = canPlaceCourseAt(course, day, si, false);
        if (attempt.ok) {
          placeCourse(course, day, si, attempt.venueIds!, attempt.invs!);
          return true;
        }
      }
    }

    for (let d = 0; d < days.length; d++) {
        const day = days[d].day;
        for (let si = 0; si < days[d].slots.length; si++) {
          const attempt = canPlaceCourseAt(course, day, si, true);
          if (attempt.ok) {
            placeCourse(course, day, si, attempt.venueIds!, attempt.invs!);
            course.offeringPrograms.forEach(p => {
                if (programDayMap[p] && programDayMap[p].has(day)) {
                  const conflictMsg = `Program/level ${p} has >1 exam on ${day} (forced for ${course.course_code})`;
                   if(!conflicts.some(c => c.reason === conflictMsg)) {
                       conflicts.push({ program: p, date: day, reason: conflictMsg });
                   }
                }
            });
            return true;
          }
        }
    }
    
    if (depth >= MAX_BACKTRACK_DEPTH) return false;

    for (let d = 0; d < days.length; d++) {
      const day = days[d].day;
      for (let si = 0; si < days[d].slots.length; si++) {
        const slotTime = days[d].slots[si].time;
        const scheduledInSlot = scheduled.filter(s => s.date === day && s.time === slotTime);
        const orderedCandidates = scheduledInSlot.slice().sort((a,b) => {
          const courseA = courses.find(c=>c.course_code===a.course_code);
          const courseB = courses.find(c=>c.course_code===b.course_code);
          if (!courseA || !courseB) return 0;
          return courseA.student_count - courseB.student_count;
        });

        for (const sRec of orderedCandidates) {
          const sCourse = courses.find(c => c.course_code === sRec.course_code);
          if (!sCourse) continue;
          
          removeScheduledExam(sCourse.course_code);
          const attempt = canPlaceCourseAt(course, day, si, false);

          if (attempt.ok) {
            placeCourse(course, day, si, attempt.venueIds!, attempt.invs!);
            if (attemptPlaceWithBacktrack(sCourse, depth + 1)) return true;
            
            removeScheduledExam(course.course_code); // backtrack
            const dayData = days.find(d => d.day === sRec.date);
            if (!dayData) continue;
            const origSlotIndex = dayData.slots.findIndex(x => x.time === sRec.time);
            const origVenues = sRec.venue_codes.map(vc => venues.find(v => v.code === vc || v.id === vc)).filter((v): v is VenueDet => !!v);
            const origInvs = sRec.invigilator_ids.map(id => staff.find(s => s.id === id)).filter((s): s is StaffDet => !!s);
            
            if (origSlotIndex !== -1 && origVenues.length > 0 && origInvs.length > 0) {
              placeCourse(sCourse, sRec.date, origSlotIndex, origVenues.map(v=>v.id), origInvs);
            }
          } else {
             const dayData = days.find(d => d.day === sRec.date);
             if (!dayData) continue;
             const origSlotIndex = dayData.slots.findIndex(x => x.time === sRec.time);
             const origVenues = sRec.venue_codes.map(vc => venues.find(v => v.code === vc || v.id === vc)).filter((v): v is VenueDet => !!v);
             const origInvs = sRec.invigilator_ids.map(id => staff.find(s => s.id === id)).filter((s): s is StaffDet => !!s);
             if (origSlotIndex !== -1 && origVenues.length > 0 && origInvs.length > 0) {
                placeCourse(sCourse, sRec.date, origSlotIndex, origVenues.map(v=>v.id), origInvs);
             }
          }
        }
      }
    }
    return false;
  }

  for (const course of sortedCourses) {
    if (!attemptPlaceWithBacktrack(course)) {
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
            if (!staffMember) throw new Error(`Invigilator with ID ${id} not found.`);
            return staffMember.name;
        })
    })),
    unscheduled_exams: unscheduled.map(u => ({ course_code: u.course_code, reason: u.reason })),
    conflicts: conflicts.length ? conflicts : undefined,
    recommendations: Object.keys(recommendations).length ? recommendations : undefined,
  };
}

export async function generateExamTimetable(
  input: GenerateExamTimetableInput
): Promise<GenerateExamTimetableOutput> {
  return await generateExamTimetableFlow(input);
}

const generateExamTimetableFlow = ai.defineFlow(
  {
    name: 'generateExamTimetableFlow',
    inputSchema: GenerateExamTimetableInputSchema,
    outputSchema: GenerateExamTimetableOutputSchema,
  },
  async (input) => {
    try {
        const result = deterministicSchedule(input);
        
        // Data sanitization step
        const sanitizedScheduled = result.scheduled_exams?.filter(exam => 
          exam.course_code && exam.date && exam.time && exam.venue_codes && exam.invigilators
        ) || [];
        const sanitizedUnscheduled = result.unscheduled_exams?.filter(exam =>
          exam.course_code && exam.reason
        ) || [];

        const totalCourses = input.courses.length;
        const scheduledCount = sanitizedScheduled.length;
        const unscheduledCount = sanitizedUnscheduled.length;

        const summary_report = `Total courses provided: ${totalCourses}. Successfully scheduled: ${scheduledCount}. Unscheduled: ${unscheduledCount}. ${unscheduledCount > 0 ? `Top reason for unscheduling: ${sanitizedUnscheduled[0]?.reason || 'multiple reasons'}.` : 'All courses were successfully scheduled.'} ${result.conflicts?.length ? `Conflicts were reported for ${result.conflicts.length} program(s).`: ''}`.trim();

        return {
          ...result,
          scheduled_exams: sanitizedScheduled,
          unscheduled_exams: sanitizedUnscheduled,
          summary_report,
        };
    } catch (error) {
        console.error("[CRITICAL] Timetable generation flow failed:", error);
         if (error instanceof Error) {
            throw new Error(`The scheduling flow failed unexpectedly: ${error.message}. Please check the server logs for details.`);
        }
        throw new Error("An unknown error occurred during the timetable generation flow.");
    }
  }
);
