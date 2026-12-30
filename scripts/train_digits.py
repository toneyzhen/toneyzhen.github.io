"""Build the browser MLP from scikit-learn's 8x8 handwritten digits."""
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import rotate, shift
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier


def main():
    digits = load_digits()
    x, test, y, labels = train_test_split(
        digits.images / 16, digits.target, test_size=.2, stratify=digits.target, random_state=42
    )
    # Augment only the training split to tolerate imprecise strokes.
    views = [x, np.sqrt(x), x ** 2]
    for dx, dy in [(0.6, 0), (-0.6, 0), (0, 0.5), (0, -0.5)]:
        views.append(shift(x, (0, dy, dx), order=1))
    for angle in [-12, 12]:
        views.append(rotate(x, angle, axes=(1, 2), reshape=False, order=1))
    model = MLPClassifier((40,), random_state=42, max_iter=160, early_stopping=True)
    model.fit(np.concatenate(views).reshape(-1, 64), np.tile(y, len(views)))
    layers = [dict(w=w.round(6).tolist(), b=b.round(6).tolist())
              for w, b in zip(model.coefs_, model.intercepts_)]
    correct = int((model.predict(test.reshape(-1, 64)) == labels).sum())
    samples = [test[labels == i][0].flatten().tolist() for i in range(10)]
    export = dict(layers=layers, correct=correct, total=len(test), samples=samples)
    target = Path(__file__).resolve().parents[1] / 'data' / 'digits.json'
    target.write_text(json.dumps(export, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{correct}/{len(test)} held-out digits correct')


if __name__ == '__main__':
    main()
