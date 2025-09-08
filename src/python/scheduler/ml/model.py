
# ml/model.py
import os
import logging
import pickle
from typing import Dict, Any, List, Tuple
import numpy as np
from sklearn.ensemble import RandomForestClassifier

MODEL_PATH = os.environ.get("SCHEDULER_ML_MODEL_PATH", "ml_model.pkl")
logger = logging.getLogger("scheduler.ml")
logger.setLevel(logging.INFO)

class MLHeuristic:
    def __init__(self, model=None):
        self.model = model
        if model is None:
            self._load_model()

    def _load_model(self):
        if os.path.exists(MODEL_PATH):
            try:
                with open(MODEL_PATH, "rb") as f:
                    self.model = pickle.load(f)
                    logger.info("ML model loaded")
            except Exception as e:
                logger.warning(f"Failed loading ML model: {e}")
                self.model = None

    def score_candidate(self, course: Dict[str,Any], day_idx: int, slot_idx: int, pool: List[Dict[str,Any]], state: Dict[str,Any]) -> float:
        if not self.model:
            # fallback heuristic
            pool_cap = sum(v.get("capacity",0) for v in pool)
            score = (course.get("student_count",0) / (pool_cap + 1))  # prefer smaller ratio
            if course.get("exam_type") == "CBT":
                score += 0.2
            score -= day_idx * 0.01
            return float(score)
        x = build_feature_vector(course, day_idx, slot_idx, pool, state)
        try:
            p = self.model.predict_proba([x])[0,1]
            return float(p)
        except Exception as e:
            logger.exception("Model scoring failed")
            return 0.0

def build_feature_vector(course: Dict[str,Any], day_idx: int, slot_idx: int, pool: List[Dict[str,Any]], state: Dict[str,Any]) -> List[float]:
    student_count = course.get("student_count",0)
    exam_type_flag = 1.0 if course.get("exam_type") == "CBT" else 0.0
    pool_capacity = float(sum(v.get("capacity",0) for v in pool))
    num_programs = float(len(course.get("offeringPrograms",[])))
    assigned_in_slot = 0.0
    # crude estimation: count venue_usage entries that match the day+slot in state
    vu = state.get("venue_usage", set())
    # state may be a set of "day|time|vid" keys; cannot easily compute count here, return 0
    return [float(student_count), exam_type_flag, pool_capacity, num_programs, float(day_idx), float(slot_idx), float(assigned_in_slot)]

def save_model(clf):
    with open(MODEL_PATH, "wb") as f:
        pickle.dump(clf, f)
    logger.info(f"Saved ML model to {MODEL_PATH}")

def load_model(heuristic: MLHeuristic):
    heuristic._load_model()
    return heuristic

# -------------------------
# Training utilities
# -------------------------
def train_from_examples(examples: List[Dict[str,Any]], heuristic: MLHeuristic=None) -> int:
    """
    examples: list of {features: [..], label: 0/1}
    Returns number of examples trained on.
    """
    X = []
    y = []
    for ex in examples:
        feats = ex.get("features")
        lab = ex.get("label")
        if feats is None or lab is None:
            continue
        X.append(feats)
        y.append(lab)
    if not X:
        return 0
    clf = RandomForestClassifier(n_estimators=200, n_jobs=-1, random_state=42)
    clf.fit(np.array(X), np.array(y))
    save_model(clf)
    if heuristic:
        heuristic.model = clf
    return len(X)

# -------------------------
# Firestore extractor
# -------------------------
def train_from_firestore_snapshots(payload: Dict[str,Any], heuristic: MLHeuristic=None) -> int:
    """
    Extract historical runs from Firestore and convert into (features,label) examples.
    payload contains optional:
      - project_id
      - snapshots_collection (default 'snapshots')
      - timetables_collection (default 'timetables')
    Returns number of examples trained on.
    """
    try:
        from google.cloud import firestore
    except Exception as e:
        logger.exception("google-cloud-firestore not installed")
        raise

    project_id = payload.get("project_id")
    snapshots_collection = payload.get("snapshots_collection", "snapshots")
    timetables_collection = payload.get("timetables_collection", "timetables")

    # initialize client (uses env var GOOGLE_APPLICATION_CREDENTIALS)
    client = firestore.Client(project=project_id) if project_id else firestore.Client()
    # load timetables - adjust to your Firestore structure
    examples = []
    # iterate timetables collection: each doc should include the input snapshot and final scheduled_exams & unscheduled_exams
    docs = client.collection(timetables_collection).stream()
    for doc in docs:
        data = doc.to_dict()
        snapshot = data.get("snapshot")  # original input snapshot
        scheduled = data.get("scheduled_exams", [])
        unscheduled = data.get("unscheduled_exams", [])
        # Build map course_code -> scheduled slot (if scheduled)
        scheduled_map = {se.get("course_code"): se for se in scheduled}
        # for each course in snapshot, create training example(s) for candidate slots that were tried vs final
        courses = snapshot.get("courses", []) if snapshot else []
        timeSlots = snapshot.get("timeSlots", []) if snapshot else []
        # naive approach: positive example = actual scheduled slot for course, negative = random other slots that were free at time
        for c in courses:
            course_code = c.get("course_code")
            # positive example if scheduled
            if course_code in scheduled_map:
                se = scheduled_map[course_code]
                # build features for that (course, day_idx, slot_idx)
                try:
                    day_idx = next(i for i,d in enumerate(timeSlots) if d.get("day") == se.get("date"))
                    # find slot idx by matching time
                    slot_idx = next(i for i,s in enumerate(timeSlots[day_idx].get("slots",[])) if s.get("time") == se.get("time"))
                    pool = [v for v in snapshot.get("venues", []) if v.get("venue_type") == (c.get("exam_type") or "").capitalize()]
                    features = build_feature_vector(c, day_idx, slot_idx, pool, {
                        "venue_usage": set(), "staff_schedule": {}, "program_day_map": {}
                    })
                    examples.append({"features": features, "label": 1})
                except Exception:
                    continue
            else:
                # negative examples: sample a few random slot positions where course wasn't scheduled
                import random
                try:
                    for _ in range(3):
                        d_idx = random.randrange(0, max(1, len(timeSlots)))
                        if not timeSlots: break
                        s_idx = random.randrange(0, max(1, len(timeSlots[d_idx].get("slots", []))))
                        pool = [v for v in snapshot.get("venues", []) if v.get("venue_type") == (c.get("exam_type") or "").capitalize()]
                        features = build_feature_vector(c, d_idx, s_idx, pool, {
                            "venue_usage": set(), "staff_schedule": {}, "program_day_map": {}
                        })
                        examples.append({"features": features, "label": 0})
                except Exception:
                    continue
    if not examples:
        raise RuntimeError("No training examples extracted from Firestore")
    n = train_from_examples(examples, heuristic)
    return n
