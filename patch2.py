with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    lines = f.readlines()

out = []
i = 0
while i < len(lines):
    line = lines[i]
    if "if (existingDocSnap) {" in line and "const docRef = doc(db, \"purchases\", existingDocSnap.id);" in lines[i+1]:
        # found the block. 
        # we need to inject resolveArea and validatedItems before `if (existingDocSnap) {`
        # and remove them from inside.
        
        # let's find resolveArea inside:
        j = i
        resolve_area_start = -1
        while j < i + 50:
            if "const resolveArea = (iArea, oRole, oName) => {" in lines[j]:
                resolve_area_start = j
                break
            j += 1
            
        validated_items_end = -1
        k = resolve_area_start
        while k < resolve_area_start + 50:
            if "const newItems = validatedItems;" in lines[k]:
                validated_items_end = k
                break
            k += 1
            
        if resolve_area_start != -1 and validated_items_end != -1:
            extracted = lines[resolve_area_start:validated_items_end]
            
            # inject extracted before `if (existingDocSnap) {`
            out.extend(extracted)
            
            # append the lines from `if (existingDocSnap) {` up to `resolve_area_start`
            out.extend(lines[i:resolve_area_start])
            
            # append `const newItems = validatedItems;`
            out.append(lines[validated_items_end])
            
            i = validated_items_end + 1
            continue
    out.append(line)
    i += 1

with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.writelines(out)
    
print("Patched using Python")
