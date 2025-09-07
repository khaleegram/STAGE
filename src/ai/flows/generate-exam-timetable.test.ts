
'use strict';

import { deterministicSchedule } from '@/lib/scheduling-logic';
import type { GenerateExamTimetableInput } from './generate-exam-timetable';

// Simple Assertion Helper
function assert(condition: boolean, message: string) {
    if (!condition) {
        throw new Error(`Assertion Failed: ${message}`);
    }
}

// Test Runner
const tests: { name: string, fn: () => void }[] = [];

function test(name: string, fn: () => void) {
    tests.push({ name, fn });
}

function runTests() {
    let passed = 0;
    let failed = 0;

    console.log("🚀 Starting Timetable Scheduler Test Suite...\n");

    for (const t of tests) {
        try {
            t.fn();
            console.log(`✅ PASSED: ${t.name}`);
            passed++;
        } catch (e: any) {
            console.error(`❌ FAILED: ${t.name}`);
            console.error(`   ${e.message}\n`);
            failed++;
        }
    }

    console.log("\n------------------------------------");
    console.log(`Test Suite Finished.`);
    console.log(`Passed: ${passed}, Failed: ${failed}, Total: ${tests.length}`);
    console.log("------------------------------------");

    if (failed > 0) {
        process.exit(1); // Exit with error code if any test fails
    }
}

// --- MOCK DATA ---
const mockCourses: GenerateExamTimetableInput['courses'] = [
    { id: 'C1', course_code: 'CS101', course_name: 'Intro to CS', exam_type: 'CBT', student_count: 150, offeringPrograms: ['CS 100L'] },
    { id: 'C2', course_code: 'CS102', course_name: 'Algorithms', exam_type: 'Written', student_count: 80, offeringPrograms: ['CS 100L'] },
    { id: 'C3', course_code: 'ENG101', course_name: 'English', exam_type: 'Written', student_count: 200, offeringPrograms: ['ENG 100L'] },
    { id: 'C4', course_code: 'PHY201', course_name: 'Physics', exam_type: 'Written', student_count: 95, offeringPrograms: ['PHY 200L'] },
    { id: 'C5', course_code: 'LAW101', course_name: 'Law', exam_type: 'Written', student_count: 500, offeringPrograms: ['LAW 100L'] },
    { id: 'C6', course_code: 'CS103', course_name: 'Data Structures', exam_type: 'Written', student_count: 80, offeringPrograms: ['CS 100L'] },
    { id: 'C7', course_code: 'CS201', course_name: 'Advanced DS', exam_type: 'Written', student_count: 70, offeringPrograms: ['CS 200L'] },
];

const mockVenues: GenerateExamTimetableInput['venues'] = [
    { id: 'V1', name: 'CBT Center', code: 'CBT1', capacity: 200, venue_type: 'CBT' },
    { id: 'V2', name: 'Hall A', code: 'HA', capacity: 100, venue_type: 'Written' },
    { id: 'V3', name: 'Hall B', code: 'HB', capacity: 100, venue_type: 'Written' },
    { id: 'V4', name: 'Auditorium', code: 'AUD', capacity: 300, venue_type: 'Written' },
];

const mockStaff: GenerateExamTimetableInput['staff'] = Array.from({ length: 10 }, (_, i) => ({
    id: `S${i + 1}`,
    name: `Staff ${i + 1}`,
    departmentName: i < 5 ? 'CS' : 'ENG',
}));

const mockTimeSlots: GenerateExamTimetableInput['timeSlots'] = [
    {
        day: '2024-01-01',
        slots: [
            { time: '09:00-11:00', type: 'standard' },
            { time: '12:00-14:00', type: 'standard' },
            { time: '15:00-17:00', type: 'standard' },
        ],
    },
    {
        day: '2024-01-02',
        slots: [
            { time: '09:00-11:00', type: 'standard' },
            { time: '12:00-14:00', type: 'standard' },
            { time: '15:00-17:00', type: 'standard' },
        ],
    },
];

// --- TEST CASES ---

test('A course is not scheduled in a venue with insufficient capacity', () => {
    const input: GenerateExamTimetableInput = {
        courses: [mockCourses.find(c => c.course_code === 'ENG101')!], // 200 students
        venues: [mockVenues.find(v => v.code === 'HA')!], // 100 capacity
        staff: mockStaff,
        timeSlots: [mockTimeSlots[0]],
    };
    const result = deterministicSchedule(input);
    assert(result.unscheduled_exams.length === 1, 'Course should be unscheduled');
    assert(result.unscheduled_exams[0].course_code === 'ENG101', 'Correct course should be unscheduled');
    assert(result.scheduled_exams.length === 0, 'No course should be scheduled');
});

test('A CBT course is only scheduled in a CBT venue', () => {
    const input: GenerateExamTimetableInput = {
        courses: [mockCourses.find(c => c.course_code === 'CS101')!],
        venues: mockVenues.filter(v => v.venue_type === 'Written'), // Only written venues
        staff: mockStaff,
        timeSlots: [mockTimeSlots[0]],
    };
    const result = deterministicSchedule(input);
    assert(result.unscheduled_exams.length === 1, 'CBT course should be unscheduled');
    assert(result.unscheduled_exams[0].course_code === 'CS101', 'CS101 should be the unscheduled course');
});

test('A Written course is only scheduled in a Written venue', () => {
    const input: GenerateExamTimetableInput = {
        courses: [mockCourses.find(c => c.course_code === 'CS102')!],
        venues: mockVenues.filter(v => v.venue_type === 'CBT'), // Only CBT venues
        staff: mockStaff,
        timeSlots: [mockTimeSlots[0]],
    };
    const result = deterministicSchedule(input);
    assert(result.unscheduled_exams.length === 1, 'Written course should be unscheduled');
});


test('A venue is not double-booked at the same time', () => {
    const input: GenerateExamTimetableInput = {
        courses: [
            mockCourses.find(c => c.course_code === 'CS102')!, // 80 students
            mockCourses.find(c => c.course_code === 'PHY201')!, // 95 students
        ],
        venues: [mockVenues.find(v => v.code === 'HA')!], // Only one written venue with 100 capacity
        staff: mockStaff,
        timeSlots: [{ day: '2024-01-01', slots: [{ time: '09:00-11:00', type: 'standard' }] }], // Only one slot
    };
    const result = deterministicSchedule(input);
    assert(result.scheduled_exams.length === 1, 'Only one course should be scheduled');
    assert(result.unscheduled_exams.length === 1, 'One course should be unscheduled due to venue clash');
});

test('An invigilator is not double-booked at the same time', () => {
    const input: GenerateExamTimetableInput = {
        courses: [
            mockCourses.find(c => c.course_code === 'CS102')!,
            mockCourses.find(c => c.course_code === 'PHY201')!,
        ],
        venues: [
            mockVenues.find(v => v.code === 'HA')!,
            mockVenues.find(v => v.code === 'HB')!,
        ],
        staff: mockStaff.slice(0, 2), // Only 2 invigilators, each exam needs 2
        timeSlots: [{ day: '2024-01-01', slots: [{ time: '09:00-11:00', type: 'standard' }] }], // Only one slot
    };

    const result = deterministicSchedule(input);
    assert(result.scheduled_exams.length === 1, 'Only one course should be scheduled due to invigilator shortage');
    assert(result.unscheduled_exams.length === 1, 'One course should be unscheduled');
});

test('An invigilator is not scheduled for more than 2 consecutive slots', () => {
    const input: GenerateExamTimetableInput = {
        courses: [
            mockCourses.find(c => c.course_code === 'CS102')!,
            mockCourses.find(c => c.course_code === 'PHY201')!,
            mockCourses.find(c => c.course_code === 'ENG101')!,
        ],
        venues: mockVenues.filter(v => v.venue_type === 'Written'),
        staff: mockStaff.slice(0, 2), // Only 2 invigilators
        timeSlots: [mockTimeSlots[0]], // One day, three slots
    };
    const result = deterministicSchedule(input);
    // With only 2 invigilators, and each exam needing 2, they will be assigned to slot 1 and slot 3, skipping slot 2.
    // One exam will be unscheduled.
    assert(result.scheduled_exams.length === 2, 'Two courses should be scheduled');
    assert(result.unscheduled_exams.length === 1, 'One course should be unscheduled due to fatigue rule');
});


test('Strict scheduling does not place two courses for the same program on the same day', () => {
    const input: GenerateExamTimetableInput = {
        courses: [
            mockCourses.find(c => c.course_code === 'CS102')!, // CS 100L
            mockCourses.find(c => c.course_code === 'CS103')!, // CS 100L
        ],
        venues: [
            mockVenues.find(v => v.code === 'HA')!,
            mockVenues.find(v => v.code === 'HB')!,
        ],
        staff: mockStaff,
        timeSlots: [mockTimeSlots[0]], // Only one day
    };
    const result = deterministicSchedule(input);
    assert(result.scheduled_exams.length === 1, 'Only one CS 100L course should be scheduled');
    assert(result.unscheduled_exams.length > 0, "The other CS 100L course should be unscheduled");
    assert(!result.conflicts || result.conflicts.length === 0, "No conflict should be reported in strict mode");
});

test('Strict scheduling does not place two courses for different levels of the same program on the same day', () => {
    const input: GenerateExamTimetableInput = {
        courses: [
            mockCourses.find(c => c.course_code === 'CS102')!, // CS 100L
            mockCourses.find(c => c.course_code === 'CS201')!, // CS 200L
        ],
        venues: [
            mockVenues.find(v => v.code === 'HA')!,
            mockVenues.find(v => v.code === 'HB')!,
        ],
        staff: mockStaff,
        timeSlots: [mockTimeSlots[0]], // Only one day
    };
    const result = deterministicSchedule(input);
    assert(result.scheduled_exams.length === 1, 'Only one CS course should be scheduled on the same day');
    assert(result.unscheduled_exams.length > 0, "The other CS course should be unscheduled");
    assert(!result.conflicts || result.conflicts.length === 0, "No conflict should be reported in strict mode");
});


test('Scheduler correctly identifies and reports unschedulable courses', () => {
    const courseThatIsTooBig = { id: 'C-TOOLARGE', course_code: 'BIG101', course_name: 'Too Big', exam_type: 'Written' as const, student_count: 1000, offeringPrograms: ['BIG'] };
    const input: GenerateExamTimetableInput = {
        courses: [courseThatIsTooBig],
        venues: mockVenues,
        staff: mockStaff,
        timeSlots: mockTimeSlots,
    };
    const result = deterministicSchedule(input);
    assert(result.unscheduled_exams.length === 1, 'The oversized course should be unscheduled');
    assert(result.scheduled_exams.length === 0, 'No course should be scheduled');
    assert(result.unscheduled_exams[0].course_code === 'BIG101', 'The correct course is in the unscheduled list');
    assert(result.unscheduled_exams[0].reason.includes('No single written venue'), 'Reason should be about venue capacity');
});

test('Scheduler correctly handles CBT venue packing', () => {
    const largeCBTCourse = { id: 'C-CBT-L', course_code: 'CBT-L', course_name: 'Large CBT', exam_type: 'CBT' as const, student_count: 350, offeringPrograms: ['CBT'] };
    const input: GenerateExamTimetableInput = {
        courses: [largeCBTCourse],
        venues: [
             { id: 'V-CBT1', name: 'CBT Center A', code: 'CBT-A', capacity: 200, venue_type: 'CBT' },
             { id: 'V-CBT2', name: 'CBT Center B', code: 'CBT-B', capacity: 200, venue_type: 'CBT' },
        ],
        staff: mockStaff,
        timeSlots: [mockTimeSlots[0]],
    };
    const result = deterministicSchedule(input);
    assert(result.scheduled_exams.length === 1, 'The large CBT course should be scheduled');
    assert(result.scheduled_exams[0].venue_codes.length === 2, 'It should be scheduled in two venues');
});

test('Scheduler unschedules CBT course if combined capacity is insufficient', () => {
    const largeCBTCourse = { id: 'C-CBT-L', course_code: 'CBT-L', course_name: 'Large CBT', exam_type: 'CBT' as const, student_count: 450, offeringPrograms: ['CBT'] };
    const input: GenerateExamTimetableInput = {
        courses: [largeCBTCourse],
        venues: [
             { id: 'V-CBT1', name: 'CBT Center A', code: 'CBT-A', capacity: 200, venue_type: 'CBT' },
             { id: 'V-CBT2', name: 'CBT Center B', code: 'CBT-B', capacity: 200, venue_type: 'CBT' },
        ],
        staff: mockStaff,
        timeSlots: [mockTimeSlots[0]],
    };
    const result = deterministicSchedule(input);
    assert(result.unscheduled_exams.length === 1, 'The oversized CBT course should be unscheduled');
});


// RUN ALL TESTS
runTests();
