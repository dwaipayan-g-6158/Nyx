import os
from pathlib import Path
import pytest
from gateway.semantic import rank


@pytest.mark.skipif(not os.getenv('NYX_MINILM'), reason='requires MiniLM bundle')
def test_semantic_search():
    notes = ['My cat is Nyx', 'I own a red car', 'My favourite fruit is mango']
    for question, index in [('What vehicle do I drive?', 1), ('Which pet lives with me?', 0),
                            ('Which produce do I enjoy eating?', 2)]:
        result = rank(question, notes, Path(os.environ['NYX_MINILM']))
        print(question, result)
        assert result[0] == index


@pytest.mark.skipif(not os.getenv('NYX_MINILM'), reason='requires MiniLM bundle')
def test_long_query_short_notes():
    notes = ['My cat is Nyx', 'I own a red car', 'My favourite fruit is mango']
    question = 'What vehicle do I drive? Please remind me of the colour and type of car that I own.'
    assert rank(question, notes, Path(os.environ['NYX_MINILM']))[0] == 1
