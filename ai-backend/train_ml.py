"""NEXUS AI Step 10 | Train an illustrative school-performance classifier.

IMPORTANT: Data is SYNTHETIC (invented). The probabilities DO NOT estimate
real student outcomes; replace with consented, high-quality historical data,
validate fairness and calibrate probabilities before any real school use.
"""
from pathlib import Path
import json

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, roc_auc_score
from sklearn.model_selection import train_test_split

FEATURES = [
    'study_hours_per_day',
    'attendance_percent',
    'previous_marks_percent',
    'assignment_completion_percent',
]
MODEL_PATH = Path(__file__).resolve().parent / 'models' / 'demo_pass_risk.joblib'
METRICS_PATH = Path(__file__).resolve().parent / 'models' / 'demo_training_metrics.json'


def make_synthetic_samples(size=1200, seed=42):
    """Generate fake historical records for explaining supervised ML only."""
    rng = np.random.default_rng(seed)
    study = rng.uniform(0, 9, size)
    attendance = rng.uniform(35, 100, size)
    previous = rng.uniform(20, 100, size)
    assignments = rng.uniform(10, 100, size)
    X = np.column_stack((study, attendance, previous, assignments))

    # Assumed toy relationship, NOT an estimate learned from real schools.
    latent = (
        0.40 * previous + 0.26 * attendance + 0.18 * assignments
        + 0.16 * np.minimum(study / 7, 1) * 100
        + rng.normal(0, 9, size)
    )
    y = (latent >= 56).astype(int)
    return X, y


def train():
    X, y = make_synthetic_samples()
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.22, random_state=21, stratify=y
    )
    clf = RandomForestClassifier(
        n_estimators=120, max_depth=8, min_samples_leaf=8,
        random_state=21, class_weight='balanced', n_jobs=1
    )
    clf.fit(X_train, y_train)
    proba = clf.predict_proba(X_test)[:, list(clf.classes_).index(1)]
    results = {
        'dataset_type': 'synthetic_demo_only',
        'rows_train': len(X_train),
        'rows_test': len(X_test),
        'features': FEATURES,
        'toy_test_accuracy': round(float(accuracy_score(y_test, proba >= .5)), 3),
        'toy_roc_auc': round(float(roc_auc_score(y_test, proba)), 3),
        'warning': 'Toy metrics measure agreement with invented labels, not real-world accuracy.',
    }
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({'model': clf, 'features': FEATURES, 'dataset_type': 'synthetic_demo_only'}, MODEL_PATH)
    METRICS_PATH.write_text(json.dumps(results, indent=2), encoding='utf-8')
    print(json.dumps(results, indent=2))
    return results


if __name__ == '__main__':
    train()
