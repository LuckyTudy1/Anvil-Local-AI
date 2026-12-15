import unittest

from textstats import top_words, word_count


class HiddenTextStatsTest(unittest.TestCase):
    def test_whitespace(self):
        self.assertEqual(word_count("one\ntwo\tthree  four\n"), 4)
        self.assertEqual(word_count(""), 0)

    def test_case_insensitive(self):
        self.assertEqual(top_words("The cat. the dog! THE end", 2), [("the", 3), ("cat", 1)])

    def test_newlines_in_top_words(self):
        self.assertEqual(top_words("red\nred blue", 2), [("red", 2), ("blue", 1)])


if __name__ == "__main__":
    unittest.main()
