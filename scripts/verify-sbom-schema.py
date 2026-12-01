import json, pathlib, sys
from jsonschema import Draft7Validator
from referencing import Registry, Resource
root=pathlib.Path(sys.argv[1])
schema_files=[root/'bom-1.6.schema.json',root/'spdx.schema.json',root/'jsf-0.82.schema.json',root/'spdx-schema.json']
schemas=[json.loads(p.read_text()) for p in schema_files]
registry=Registry().with_resources([(s['$id'],Resource.from_contents(s)) for s in schemas])
for schema,name in [(schemas[0],'cyclonedx.json'),(schemas[-1],'spdx.json')]:
    report=json.loads((root/name).read_text())
    assert report['status']=='PASS'
    Draft7Validator(schema,registry=registry).validate(report['bom'])
    print(name+': official schema PASS')
