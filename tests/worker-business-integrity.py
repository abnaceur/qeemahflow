"""Run in the worker image: docker compose exec -T ai-worker python - < tests/worker-business-integrity.py"""
import asyncio
import io
import json
from fastapi import HTTPException, UploadFile
from openpyxl import Workbook, load_workbook
from main import fill_workbook


async def check():
    workbook = Workbook()
    workbook.active.title = 'Inputs'
    workbook.active['B1'] = '=A1*2'
    source = io.BytesIO()
    workbook.save(source)

    async def fill(cell, value):
        return await fill_workbook(
            UploadFile(filename='test.xlsx', file=io.BytesIO(source.getvalue())),
            json.dumps([{'sheet': 'Inputs', 'cell': cell, 'value': value}]),
        )

    response = await fill('A1', '123.45')
    result = load_workbook(io.BytesIO(response.body))
    assert result['Inputs']['A1'].value == 123.45
    assert result['Inputs']['A1'].data_type == 'n'
    assert result['Inputs']['B1'].value == '=A1*2'
    assert result.calculation.fullCalcOnLoad
    assert result.calculation.forceFullCalc
    for cell, value in [('B1', '1'), ('A1', 'NaN'), ('A1', '=1+1'), ('A1', '-1'), ('A1', '1000000000000001')]:
        try:
            await fill(cell, value)
        except HTTPException as error:
            assert error.status_code == 422
        else:
            raise AssertionError(f'Unsafe mapping accepted: {cell} {value}')
    print('PASS: numeric workbook mapping, recalculation flags, preserved formulas and five unsafe mapping rejections')


asyncio.run(check())
