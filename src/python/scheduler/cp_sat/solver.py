
# cp_sat/solver.py
from ortools.sat.python import cp_model
from typing import Dict, Any, List
import logging
from math import ceil

logger = logging.getLogger("scheduler.cp_sat")
logger.setLevel(logging.INFO)

def compute_cbt_invigilators(n_students: int) -> int:
    if n_students < 200:
        return 4
    if n_students <= 500:
        return 6
    return 8 + ceil((n_students - 500) / 100)

def cp_sat_try_schedule(input_snapshot: Dict[str,Any], existing_schedule: Dict[str,Any], timeout_seconds: int = 60) -> Dict[str,Any]:
    """
    Try to schedule remaining unscheduled courses using CP-SAT.
    input_snapshot: full input (courses, venues, staff, timeSlots)
    existing_schedule: result of deterministic schedule (we will treat scheduled items as fixed)
    """
    courses = input_snapshot.get("courses", [])
    venues = input_snapshot.get("venues", [])
    staff = input_snapshot.get("staff", [])
    time_slots = input_snapshot.get("timeSlots", [])

    # Build maps and lists
    course_map = {c['course_code']: c for c in courses}
    scheduled_codes = {s['course_code'] for s in existing_schedule.get('scheduled_exams', [])}
    unscheduled_codes = [u['course_code'] for u in existing_schedule.get('unscheduled_exams', [])]

    # Subset to attempt
    to_schedule = [course_map[code] for code in unscheduled_codes if code in course_map]

    # Build slot list
    slot_list = []
    for d in time_slots:
        for s in d['slots']:
            slot_list.append({'day': d['day'], 'time': s['time'], 'type': s['type']})

    # index maps
    c_idx = {c['course_code']: i for i,c in enumerate(to_schedule)}
    num_c = len(to_schedule)
    num_slots = len(slot_list)

    # split venues
    written_venues = [v for v in venues if v['venue_type']=='Written']
    cbt_venues = [v for v in venues if v['venue_type']=='CBT']

    model = cp_model.CpModel()

    # variables
    z = {}
    for i in range(num_c):
        for t in range(num_slots):
            z[(i,t)] = model.NewBoolVar(f"z_{i}_{t}")

    # each course scheduled at most once
    for i in range(num_c):
        model.Add(sum(z[(i,t)] for t in range(num_slots)) <= 1)

    # venue occupancy - simple model: ensure capacity available
    # For written: need at least one written venue with cap >= students and free at that slot (we ignore fixed scheduled conflicts for simplicity)
    # For CBT: assign multiple CBT venues (packing)
    # For brevity we'll only enforce that at a slot the aggregate capacity across available venues >= students if course scheduled at that slot
    written_caps = [v['capacity'] for v in written_venues]
    cbt_caps = [v['capacity'] for v in cbt_venues]
    total_written_cap = sum(written_caps) if written_caps else 0
    total_cbt_cap = sum(cbt_caps) if cbt_caps else 0

    for i, course in enumerate(to_schedule):
        for t in range(num_slots):
            if course['exam_type'] == 'Written':
                # if no single written venue >= students, permit split across written halls (less desirable but allowed)
                if total_written_cap < course['student_count']:
                    # cannot be scheduled ever
                    model.Add(z[(i,t)] == 0)
            else:
                # CBT
                if total_cbt_cap < course['student_count']:
                    model.Add(z[(i,t)] == 0)

    # student clash constraint with existing schedule:
    # For any existing scheduled exam, we ensure we don't place a course that shares program/level at same slot
    # Build map slot->existing programs
    existing_slot_programs = {}
    for se in existing_schedule.get('scheduled_exams', []):
        key = (se['date'], se['time'])
        # existing course code -> look up program(s) from snapshot
        c = course_map.get(se['course_code'])
        if not c: continue
        existing_slot_programs.setdefault(key, set()).update(c.get('offeringPrograms', []))

    # create mapping from slot idx to date/time
    slot_idx_to_key = [(s['day'], s['time']) for s in slot_list]
    for i, course in enumerate(to_schedule):
        for t in range(num_slots):
            day, time = slot_idx_to_key[t]
            # if key exists and any program overlap -> disallow
            ex_programs = existing_slot_programs.get((day, time), set())
            if any(p in ex_programs for p in course.get('offeringPrograms', [])):
                model.Add(z[(i,t)] == 0)

    # objective: maximize number scheduled
    total = sum(z[(i,t)] for i in range(num_c) for t in range(num_slots))
    model.Maximize(total)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = timeout_seconds
    solver.parameters.num_search_workers = 8

    res = solver.Solve(model)
    scheduled = []
    unscheduled = []

    if res == cp_model.OPTIMAL or res == cp_model.FEASIBLE:
        for i, course in enumerate(to_schedule):
            placed = False
            for t in range(num_slots):
                if solver.Value(z[(i,t)]) == 1:
                    # place course at slot_list[t]
                    s = slot_list[t]
                    scheduled.append({
                        'course_code': course['course_code'],
                        'date': s['day'],
                        'time': s['time'],
                        'venue_codes': [],  # not computed here (post-process needed)
                        'invigilators': []
                    })
                    placed = True
                    break
            if not placed:
                unscheduled.append({'course_code': course['course_code'], 'reason': 'CP-SAT could not place'})
    else:
        # no feasible placements found
        for course in to_schedule:
            unscheduled.append({'course_code': course['course_code'], 'reason': 'CP-SAT infeasible'})

    # Merge with existing schedule: prefer existing scheduled result for those already scheduled
    final_scheduled = existing_schedule.get('scheduled_exams', []) + scheduled
    final_unscheduled = unscheduled

    return {
        'scheduled_exams': final_scheduled,
        'unscheduled_exams': final_unscheduled,
        'conflicts': existing_schedule.get('conflicts', []),
        'recommendations': existing_schedule.get('recommendations', {}),
        'summary_report': f"CP-SAT scheduled {len(scheduled)} additional exams, {len(final_unscheduled)} remain unscheduled."
    }
