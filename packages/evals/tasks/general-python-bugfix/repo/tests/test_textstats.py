import unittest

from textstats import top_words, word_count


class TextStatsTest(unittest.TestCase):
    def test_word_count(self):
        self.assertEqual(word_count("one two  three"), 3)

    def test_top_words(self):
        self.assertEqual(top_words("b a b", 1), [("b", 2)])


if __name__ == "__main__":
    unittest.main()
