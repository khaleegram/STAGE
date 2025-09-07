
from flask import Flask, request, jsonify
import json

app = Flask(__name__)

def required_invigilators_for_written(student_count):
    # Default to 1 invigilator per 40 students, with a minimum of 2.
    # These values can be fetched from settings in a real implementation.
    per_student_ratio = 40
    min_invigilators = 2
    return max(min_invigilators, (student_count // per_student_ratio) + 1)

def required_invigilators_for_cbt(student_count):
    # Tiered system for CBT invigilation
    if student_count < 200:
        return 4
    elif student_count <= 500:
        return 6
    else:
        return 8

def deterministic_schedule(input_data):
    courses = input_data.get('courses', [])
    venues = input_data.get('venues', [])
    staff = input_data.get('staff', [])
    time_slots = input_data.get('timeSlots', [])

    written_venues = sorted([v for v in venues if v['venue_type'] == 'Written'], key=lambda x: x['capacity'])
    cbt_venues = sorted([v for v in venues if v['venue_type'] == 'CBT'], key=lambda x: -x['capacity'])

    days = [{'day': d['day'], 'slots': d['slots']} for d in time_slots]
    if not days:
        return {
            'scheduled_exams': [],
            'unscheduled_exams': [{'course_code': c['course_code'], 'reason': 'No days/time slots provided'} for c in courses],
            'conflicts': []
        }

    venue_usage = set()
    staff_schedule = {s['id']: {} for s in staff}
    program_level_day_map = {}

    def get_venue_usage_key(day, time, venue_id):
        return f"{day}|{time}|{venue_id}"

    def get_staff_total_assigned(staff_id):
        days_map = staff_schedule.get(staff_id, {})
        return sum(len(slots) for slots in days_map.values())

    def find_invigilators(needed, day, slot_index):
        candidates = []
        for s in staff:
            day_sched = staff_schedule.get(s['id'], {}).get(day, set())
            if slot_index in day_sched:
                continue
            
            # Fatigue check: No more than 2 consecutive slots
            is_fatigued = (slot_index - 1 in day_sched and slot_index - 2 in day_sched) or \
                          (slot_index + 1 in day_sched and slot_index + 2 in day_sched) or \
                          (slot_index - 1 in day_sched and slot_index + 1 in day_sched)
            if is_fatigued:
                continue
            
            candidates.append(s)

        if len(candidates) < needed:
            return None
        
        # Prioritize invigilators with fewer assignments
        candidates.sort(key=lambda s: get_staff_total_assigned(s['id']))
        return candidates[:needed]

    def pack_venues_for_course(course, day, time, available_venues):
        free_venues = [v for v in available_venues if get_venue_usage_key(day, time, v['id']) not in venue_usage]
        
        # For written exams, try to find a single venue first. If not, pack.
        if course['exam_type'] == 'Written':
            single_venue = next((v for v in free_venues if v['capacity'] >= course['student_count']), None)
            if single_venue:
                return [single_venue]

        # Pack venues for CBT or large Written exams
        packed_venues = []
        total_capacity = 0
        for venue in free_venues:
            packed_venues.append(venue)
            total_capacity += venue['capacity']
            if total_capacity >= course['student_count']:
                return packed_venues
        return None


    scheduled_exams = []
    unscheduled_exams_map = {}
    conflicts = []

    # Sort courses: CBT first, then by student count
    sorted_courses = sorted(courses, key=lambda c: (c['exam_type'] != 'CBT', -c['student_count']))

    # Pass 1: Strict scheduling (no program-level collision on the same day)
    remaining_courses = []
    for course in sorted_courses:
        placed = False
        for day_info in days:
            day = day_info['day']
            for i, slot in enumerate(day_info['slots']):
                program_collision = any(
                    day in program_level_day_map.get(pl, set()) for pl in course['offeringPrograms']
                )
                if program_collision:
                    continue

                needed_invigilators = required_invigilators_for_cbt(course['student_count']) if course['exam_type'] == 'CBT' else required_invigilators_for_written(course['student_count'])
                invigilators = find_invigilators(needed_invigilators, day, i)
                
                venue_pool = cbt_venues if course['exam_type'] == 'CBT' else written_venues
                chosen_venues = pack_venues_for_course(course, day, slot['time'], venue_pool)

                if invigilators and chosen_venues:
                    # Place course
                    for v in chosen_venues:
                        venue_usage.add(get_venue_usage_key(day, slot['time'], v['id']))
                    for inv in invigilators:
                        staff_schedule.setdefault(inv['id'], {}).setdefault(day, set()).add(i)
                    for pl in course['offeringPrograms']:
                        program_level_day_map.setdefault(pl, set()).add(day)
                    
                    scheduled_exams.append({
                        'course_code': course['course_code'],
                        'date': day,
                        'time': slot['time'],
                        'venue_codes': [v['code'] for v in chosen_venues],
                        'invigilators': [s['name'] for s in invigilators]
                    })
                    placed = True
                    break
            if placed:
                break
        if not placed:
            remaining_courses.append(course)

    # Pass 2: Relaxed scheduling (allow program-level collision, report as conflict)
    final_unscheduled = []
    for course in remaining_courses:
        placed = False
        for day_info in days:
            day = day_info['day']
            for i, slot in enumerate(day_info['slots']):
                needed_invigilators = required_invigilators_for_cbt(course['student_count']) if course['exam_type'] == 'CBT' else required_invigilators_for_written(course['student_count'])
                invigilators = find_invigilators(needed_invigilators, day, i)
                
                venue_pool = cbt_venues if course['exam_type'] == 'CBT' else written_venues
                chosen_venues = pack_venues_for_course(course, day, slot['time'], venue_pool)

                if invigilators and chosen_venues:
                    # Report conflict if necessary
                    for pl in course['offeringPrograms']:
                        if day in program_level_day_map.get(pl, set()):
                            conflicts.append({
                                'program': pl,
                                'course_code': course['course_code'],
                                'date': day,
                                'reason': f"Program/level {pl} has more than one exam on this day."
                            })

                    # Place course
                    for v in chosen_venues:
                        venue_usage.add(get_venue_usage_key(day, slot['time'], v['id']))
                    for inv in invigilators:
                        staff_schedule.setdefault(inv['id'], {}).setdefault(day, set()).add(i)
                    for pl in course['offeringPrograms']:
                        program_level_day_map.setdefault(pl, set()).add(day)

                    scheduled_exams.append({
                        'course_code': course['course_code'],
                        'date': day,
                        'time': slot['time'],
                        'venue_codes': [v['code'] for v in chosen_venues],
                        'invigilators': [s['name'] for s in invigilators]
                    })
                    placed = True
                    break
            if placed:
                break
        if not placed:
            unscheduled_exams_map[course['course_code']] = {'course_code': course['course_code'], 'reason': 'Could not find a suitable slot with available venues and invigilators.'}


    return {
        'scheduled_exams': scheduled_exams,
        'unscheduled_exams': list(unscheduled_exams_map.values()),
        'conflicts': conflicts
    }

@app.route('/schedule', methods=['POST'])
def schedule():
    try:
        input_data = request.get_json()
        if not input_data:
            return jsonify({"error": "Invalid input"}), 400
        
        # Here you can add validation for the input_data if needed
        
        result = deterministic_schedule(input_data)
        
        return jsonify(result)
    except Exception as e:
        app.logger.error(f"An error occurred: {e}")
        return jsonify({"error": "An internal error occurred", "details": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5001)
