"""Simple statistics about a piece of text."""


def word_count(text):
    """Number of words in the text."""
    return len([w for w in text.split(" ") if w != ""])


def top_words(text, n=3):
    """The n most common words, most common first, as (word, count) pairs.

    Ties are broken alphabetically.
    """
    counts = {}
    for word in text.split(" "):
        word = word.strip(".,!?;:")
        if word:
            counts[word] = counts.get(word, 0) + 1
    return sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:n]
