import os
import sys

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ml_pipeline import dataset_quality, train, validate_training_frame  # noqa: E402


def training_frame():
    rows = []
    for label in (0, 1):
        for participant in range(5):
            subject_id = f"{label}-{participant}"
            for task_index, task in enumerate(("task-a", "task-b")):
                rows.append({
                    "subject_id": subject_id,
                    "task": task,
                    "label": label,
                    "feature_a": label * 2 + participant + task_index / 10,
                    "feature_b": participant * 3 + task_index,
                })
    return pd.DataFrame(rows)


def test_training_frame_accepts_missing_values_for_pipeline_imputation():
    original = training_frame()
    frame = original.copy()
    frame.loc[0, "feature_b"] = np.nan

    validated, features = validate_training_frame(frame)

    assert features == ["feature_a", "feature_b"]
    assert validated["feature_b"].isna().sum() == 1
    assert original["feature_b"].isna().sum() == 0


@pytest.mark.parametrize(
    ("mutate", "message"),
    [
        (lambda frame: frame.assign(label=2), "kedua kelas"),
        (lambda frame: frame.assign(feature_a="teks"), "fitur pelatihan"),
        (lambda frame: frame.assign(feature_a=np.inf), "tak hingga"),
        (lambda frame: frame.assign(feature_a=np.nan), "setidaknya satu nilai"),
        (lambda frame: frame.assign(subject_id=""), "ID peserta"),
    ],
)
def test_training_frame_rejects_invalid_values(mutate, message):
    with pytest.raises(ValueError, match=message):
        validate_training_frame(mutate(training_frame()))


def test_training_frame_rejects_conflicting_labels_and_too_few_groups():
    conflicting = training_frame()
    conflicting.loc[conflicting.index[0], "label"] = 1
    with pytest.raises(ValueError, match="satu label"):
        validate_training_frame(conflicting)

    too_few = training_frame()
    too_few = too_few[too_few["subject_id"] != "1-4"]
    with pytest.raises(ValueError, match="minimal 5 peserta"):
        validate_training_frame(too_few)


def test_training_report_includes_participant_level_metrics_per_fold(tmp_path):
    report = train("logistic", training_frame(), tmp_path)

    assert report["participant_level"]["participants"] == 10
    assert len(report["folds"]) == 5
    assert all(fold["overlap"] == 0 for fold in report["folds"])
    assert sum(fold["test_participants"] for fold in report["folds"]) == 10
    assert all(
        fold["participant_level"]["participants"] == fold["test_participants"]
        and "macro_f1" in fold["participant_level"]
        for fold in report["folds"]
    )


def test_train_rejects_unsupported_algorithm():
    with pytest.raises(ValueError, match="Algoritme tidak tersedia"):
        train("unknown", training_frame())


def test_dataset_quality_reports_aggregate_data_issues():
    frame = pd.DataFrame({
        "subject_id": ["a", "a", "b", "b"],
        "task": ["task-a", "task-a", "task-a", "task-b"],
        "label": [0, 1, 1, 1],
        "feature_a": [1.0, np.nan, 2.0, 3.0],
        "feature_b": [np.nan, np.nan, 5.0, 6.0],
    })

    quality = dataset_quality(frame)

    assert quality == {
        "missing_feature_cells": 3,
        "feature_cells": 8,
        "missing_feature_percent": 37.5,
        "features_with_missing": 2,
        "participants_with_conflicting_labels": 1,
        "duplicate_subject_task_rows": 1,
        "class_participants": {"0": 1, "1": 2},
    }
