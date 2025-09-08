
# app.py
import logging
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Dict, Any

from scheduler.core import deterministic_schedule_safe
from ml.model import MLHeuristic, train_from_firestore_snapshots, load_model
from cp_sat.solver import cp_sat_try_schedule

logger = logging.getLogger("scheduler_service")
logging.basicConfig(level=logging.INFO)

app = FastAPI(title="Exam Scheduler Service")

# --- Pydantic API models (minimal; full validation done in scheduler/core) ---
class TimeSlot(BaseModel):
    time: str
    type: str  # 'written'|'cbt'|'overflow'

class DaySlots(BaseModel):
    day: str
    slots: List[TimeSlot]

class Course(BaseModel):
    id: str
    course_code: str
    course_name: Optional[str]
    exam_type: str  # 'CBT'|'Written'
    offeringPrograms: List[str]
    student_count: int

class Venue(BaseModel):
    id: str
    name: Optional[str]
    code: Optional[str]
    capacity: int
    venue_type: str  # 'CBT'|'Written'

class Staff(BaseModel):
    id: str
    name: str
    collegeName: Optional[str] = None
    departmentName: Optional[str] = None

class ScheduleInput(BaseModel):
    courses: List[Course]
    venues: List[Venue]
    staff: List[Staff]
    timeSlots: List[DaySlots]
    config: Optional[Dict[str, Any]] = None
    use_cp_sat_fallback: Optional[bool] = True
    cp_sat_timeout_seconds: Optional[int] = 60

# instantiate ML heuristic (holds model in-memory)
ml = MLHeuristic()
# try load existing model if present
load_model(ml)

@app.post("/train/firestore")
async def train_from_firestore(payload: Dict[str, Any]):
    """
    Train ML model by extracting historical snapshots + timetables from Firestore.
    payload must include:
      - project_id (or rely on GOOGLE_APPLICATION_CREDENTIALS env var)
      - collection names or paths (optional)
    """
    try:
        count = train_from_firestore_snapshots(payload, ml)
        return {"status": "ok", "trained_examples": count}
    except Exception as e:
        logger.exception("Training from Firestore failed")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/schedule")
async def schedule_route(payload: ScheduleInput):
    """
    Primary scheduling endpoint. Runs deterministic scheduler (with ML heuristic guidance),
    then, if allowed, runs CP-SAT fallback on remaining unscheduled courses.
    """
    try:
        input_dict = payload.dict()
        # deterministic attempt (fast, explainable)
        res = deterministic_schedule_safe(input_dict, ml_heuristic=ml, config=input_dict.get("config"))
        # if unscheduled remain and user allowed fallback -> try CP-SAT
        unscheduled = res.get("unscheduled_exams") or []
        if payload.use_cp_sat_fallback and unscheduled:
            logger.info(f"{len(unscheduled)} unscheduled after deterministic run; invoking CP-SAT fallback")
            try:
                cp_res = cp_sat_try_schedule(input_dict, existing_schedule=res, timeout_seconds=payload.cp_sat_timeout_seconds)
                # merge cp_res into original result (replace best)
                # cp_res returns scheduled_exams, unscheduled_exams, recommendations, conflicts
                res = cp_res
            except Exception as e:
                logger.exception("CP-SAT fallback failed; returning deterministic result")
                # keep deterministic result but add warning
                res["summary_report"] = (res.get("summary_report","") + f" CP-SAT fallback failed: {str(e)}")
        return res
    except Exception as e:
        logger.exception("Scheduling endpoint failed")
        raise HTTPException(status_code=500, detail=str(e))
