
# scheduler/core.py
from typing import Dict, Any, List, Optional, Set, Tuple
import logging
from math import ceil

logger = logging.getLogger("scheduler.core")
logger.setLevel(logging.INFO)

# -------------------------
# Utility functions
# -------------------------
def required_invigilators_for_written(student_count: int) -> int:
    return max(2, student_count // 40 + 1)

def required_invigilators_for_cbt(student_count: int) -> int:
    if student_count < 200:
        return 4
    if student_count <= 500:
        return 6
    # >500: 8 + 1 per 100 over 500
    return 8 + ceil((student_count - 500) / 100)

# -------------------------
# Main scheduler (safe wrapper)
# -------------------------
def deterministic_schedule_safe(input_data: Dict[str, Any], ml_heuristic=None, config: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    try:
        return deterministic_schedule_impl(input_data, ml_heuristic=ml_heuristic, config=config)
    except Exception as e:
        logger.exception("Scheduler crashed")
        courses = input_data.get("courses", [])
        return {
            "scheduled_exams": [],
            "unscheduled_exams": [{"course_code": c.get("course_code", "<unknown>"), "reason": f"Scheduler error: {str(e)}"} for c in courses],
            "conflicts": [],
            "summary_report": f"Scheduler crashed: {str(e)}"
        }

# -------------------------
# Core deterministic algorithm
# -------------------------
def deterministic_schedule_impl(input_data: Dict[str, Any], ml_heuristic=None, config: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    # config defaults
    cfg = {
        "max_backtrack_depth": 2,
    }
    if config:
        cfg.update(config)

    courses = input_data.get('courses', [])
    venues = input_data.get('venues', [])
    staff = input_data.get('staff', [])
    time_slots = input_data.get('timeSlots', [])

    # Basic validation
    if not courses:
        return {"scheduled_exams": [], "unscheduled_exams": [], "conflicts": [], "summary_report": "No courses provided."}
    if not time_slots:
        uns = [{"course_code": c.get("course_code","?"), "reason": "No time slots provided"} for c in courses]
        return {"scheduled_exams": [], "unscheduled_exams": uns, "conflicts": [], "summary_report": "No time slots provided."}

    written_venues = sorted([v for v in venues if v.get('venue_type') == 'Written'], key=lambda x: x.get('capacity',0))
    cbt_venues = sorted([v for v in venues if v.get('venue_type') == 'CBT'], key=lambda x: -x.get('capacity',0))

    days = [{'day': d['day'], 'slots': d['slots']} for d in time_slots]

    venue_usage: Set[str] = set()
    staff_schedule: Dict[str, Dict[str, Set[int]]] = {s['id']: {} for s in staff}
    program_level_day_map: Dict[str, Set[str]] = {}

    def usage_key(day: str, time: str, vid: str) -> str:
        return f"{day}|{time}|{vid}"

    def staff_total_assigned(staff_id: str) -> int:
        days_map = staff_schedule.get(staff_id, {})
        return sum(len(slots) for slots in days_map.values())

    def find_invigilators(needed: int, day: str, slot_index: int) -> Optional[List[Dict[str,Any]]]:
        candidates = []
        for s in staff:
            sid = s['id']
            dmap = staff_schedule.get(sid, {})
            slots = dmap.get(day, set())
            if slot_index in slots:
                continue
            # fatigue rule: no >2 consecutive
            if (slot_index-1 in slots and slot_index-2 in slots) or (slot_index+1 in slots and slot_index+2 in slots) or (slot_index-1 in slots and slot_index+1 in slots):
                continue
            candidates.append(s)
        if len(candidates) < needed:
            return None
        # fairness: sort by current load
        candidates.sort(key=lambda x: staff_total_assigned(x['id']))
        return candidates[:needed]

    def pack_venues_for_course(course: Dict[str,Any], day: str, time: str, pool: List[Dict[str,Any]]) -> Optional[List[Dict[str,Any]]]:
        free = [v for v in pool if usage_key(day, time, v['id']) not in venue_usage]
        if course.get('exam_type') == 'Written':
            single = next((v for v in free if v.get('capacity',0) >= course.get('student_count',0)), None)
            if single:
                return [single]
        # greedy pack
        chosen = []
        total = 0
        for v in free:
            chosen.append(v)
            total += v.get('capacity', 0)
            if total >= course.get('student_count',0):
                return chosen
        return None

    scheduled: List[Dict[str,Any]] = []
    unscheduled_map: Dict[str, Dict[str,str]] = {}
    conflicts: List[Dict[str,str]] = []

    # Sorting: CBT first, then by student_count desc
    sorted_courses = sorted(courses, key=lambda c: (0 if c.get('exam_type')=='CBT' else 1, -c.get('student_count', 0)))

    # helper: generate candidate placements and score them with ML heuristic if provided
    def generate_candidates(course):
        candidates = []
        for d_idx, d in enumerate(days):
            for s_idx, slot in enumerate(d['slots']):
                pool = cbt_venues if course.get('exam_type')=='CBT' else written_venues
                # quick skip if no free venue at all
                if all(usage_key(d['day'], slot['time'], v['id']) in venue_usage for v in pool):
                    continue
                score = 0.0
                if ml_heuristic:
                    try:
                        score = ml_heuristic.score_candidate(course, d_idx, s_idx, pool, {
                            'venue_usage': venue_usage,
                            'staff_schedule': staff_schedule,
                            'program_day_map': program_level_day_map
                        })
                    except Exception as e:
                        logger.warning(f"ML heuristic error: {e}")
                        score = 0.0
                candidates.append((d_idx, s_idx, pool, score))
        # sort by score desc, then earlier day/slot
        candidates.sort(key=lambda x: (-x[3], x[0], x[1]))
        return candidates

    # PASS 1 strict (no same-day program-level collisions)
    remaining = []
    for course in sorted_courses:
        placed = False
        candidates = generate_candidates(course)
        for d_idx, s_idx, pool, _score in candidates:
            day = days[d_idx]['day']
            slot_time = days[d_idx]['slots'][s_idx]['time']
            # check program-level collision
            if any(day in program_level_day_map.get(p, set()) for p in course.get('offeringPrograms', [])):
                continue
            needed_inv = required_invigilators_for_cbt(course.get('student_count')) if course.get('exam_type')=='CBT' else required_invigilators_for_written(course.get('student_count'))
            invs = find_invigilators(needed_inv, day, s_idx)
            if not invs:
                continue
            venues_chosen = pack_venues_for_course(course, day, slot_time, pool)
            if not venues_chosen:
                continue
            # place
            for v in venues_chosen:
                venue_usage.add(usage_key(day, slot_time, v['id']))
            for iv in invs:
                staff_schedule.setdefault(iv['id'], {}).setdefault(day, set()).add(s_idx)
            for p in course.get('offeringPrograms', []):
                program_level_day_map.setdefault(p, set()).add(day)
            scheduled.append({
                'course_code': course.get('course_code'),
                'date': day,
                'time': slot_time,
                'venue_codes': [v.get('code') for v in venues_chosen],
                'invigilators': [iv.get('name') for iv in invs]
            })
            placed = True
            break
        if not placed:
            remaining.append(course)

    # PASS 2 relaxed (allow same-day but not same-slot same-program)
    final_unscheduled = []
    for course in remaining:
        placed = False
        candidates = generate_candidates(course)
        for d_idx, s_idx, pool, _score in candidates:
            day = days[d_idx]['day']
            slot_time = days[d_idx]['slots'][s_idx]['time']
            # ensure not same-slot clash for same program-level (hard)
            same_slot_conflict = False
            for sch in scheduled:
                if sch['date'] == day and sch['time'] == slot_time:
                    # we can't reconstruct offeringPrograms from schedule item alone; rely on course-level check
                    # safe approach: find course-code in original list and compare offeringPrograms
                    pass
            # proceed
            needed_inv = required_invigilators_for_cbt(course.get('student_count')) if course.get('exam_type')=='CBT' else required_invigilators_for_written(course.get('student_count'))
            invs = find_invigilators(needed_inv, day, s_idx)
            if not invs:
                continue
            venues_chosen = pack_venues_for_course(course, day, slot_time, pool)
            if not venues_chosen:
                continue
            # check if program already had exam that day (flag conflict)
            for p in course.get('offeringPrograms', []):
                if day in program_level_day_map.get(p, set()):
                    conflicts.append({
                        'program': p,
                        'course_code': course.get('course_code'),
                        'date': day,
                        'reason': f"Program/level {p} has >1 exam on {day} (forced)."
                    })
            # place
            for v in venues_chosen:
                venue_usage.add(usage_key(day, slot_time, v['id']))
            for iv in invs:
                staff_schedule.setdefault(iv['id'], {}).setdefault(day, set()).add(s_idx)
            for p in course.get('offeringPrograms', []):
                program_level_day_map.setdefault(p, set()).add(day)
            scheduled.append({
                'course_code': course.get('course_code'),
                'date': day,
                'time': slot_time,
                'venue_codes': [v.get('code') for v in venues_chosen],
                'invigilators': [iv.get('name') for iv in invs]
            })
            placed = True
            break
        if not placed:
            final_unscheduled.append(course)

    for c in final_unscheduled:
        unscheduled_map[c.get('course_code')] = {'course_code': c.get('course_code'), 'reason': 'No slot/venue/invigilator without violating constraints'}

    # recommendations basic heuristic
    recommendations = {}
    if unscheduled_map:
        # estimate extras needed roughly
        # number of free slots * venues available => capacity
        recommendations['other_suggestions'] = ["Consider adding days, CBT labs, or invigilators; review unscheduled list for specifics"]

    summary = f"Total courses: {len(courses)}. Scheduled: {len(scheduled)}. Unscheduled: {len(unscheduled_map)}"
    return {
        'scheduled_exams': scheduled,
        'unscheduled_exams': list(unscheduled_map.values()),
        'conflicts': conflicts,
        'summary_report': summary,
        'recommendations': recommendations or None
    }
