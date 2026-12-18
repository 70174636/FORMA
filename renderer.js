import { createCutout, photoSurface } from './surface.js';
import { setupStudio } from './studio.js';
import { setupModeling, primitives } from './modeling.js';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
window.addEventListener('DOMContentLoaded', () => {

    // APPLICATION ELEMENTS
    const appName = window.formaAPI.appName;

    const viewport = document.getElementById('viewport');

    if (!viewport) {
        console.error('FORMA error: 3D viewport was not found.');
        return;
    }

    // IMAGE UPLOAD ELEMENTS
    const startImportBtn = document.getElementById('startImportBtn');
    const importBtn = document.getElementById('importBtn');
    const changeImageBtn = document.getElementById('changeImageBtn');
    const welcomeContent = document.getElementById('welcomeContent');
    const imagePreview = document.getElementById('imagePreview');
    const previewImage = document.getElementById('previewImage');
    const imageName = document.getElementById('imageName');
    let selectedImagePath = null;
    const removeImageBtn = document.getElementById('removeImageBtn');

    // THREE.JS SCENE
    const scene = new THREE.Scene();
    const gltfLoader = new GLTFLoader();
   const gltfExporter = new GLTFExporter(); 

    // LOAD AI-GENERATED GLB MODEL
    function loadAIModel(modelBase64 = null, local = null, outlineOnly = false) {
        return new Promise((resolve, reject) => {

            // PROCESS LOADED GLB
            const processLoadedModel = (gltf) => {
                try {

                    const aiModel = gltf.scene;
                    const meshes = [];

                    aiModel.updateMatrixWorld(true);

                    aiModel.traverse((child) => {
                        if (child.isMesh) {
                            const mesh = child.clone(false);

                            mesh.geometry = child.geometry.clone();

                            mesh.material = Array.isArray(child.material)
                                ? child.material.map(material => material.clone())
                                : child.material.clone();

                            child.updateWorldMatrix(true, false);

                            // Bake TripoSR's Z-up coordinates once, before the user edits the mesh.
                            mesh.geometry.applyMatrix4(child.matrixWorld);
                            orientTripo(mesh.geometry);
                            mesh.position.copy(mesh.geometry.boundingBox.getCenter(new THREE.Vector3()));
                            mesh.geometry.center();
                            mesh.quaternion.identity();
                            mesh.scale.setScalar(1);
                            mesh.matrixAutoUpdate = true;
                            mesh.userData.yUp = true;

                            mesh.userData.name = outlineOnly?'Outline preview':'AI Generated Model';
                            mesh.userData.geometryName = outlineOnly?'Outline preview':'AI Mesh';
                            mesh.userData.locked = false;
                            mesh.userData.isAIModel = true;

                            mesh.castShadow = true;
                            mesh.receiveShadow = true;

                            meshes.push(mesh);
                        }
                    });

                    if (meshes.length === 0) {
                        throw new Error('No 3D mesh found in generated GLB.');
                    }

                    meshes.forEach((mesh, index) => {
                        mesh.userData.name = local && imageName.textContent ? imageName.textContent.replace(/\.[^.]+$/, '') : index === 0
                            ? 'AI Generated Model'
                            : 'AI Generated Model ' + (index + 1);

                        [mesh.material].flat().forEach(m => { m.wireframe = wireframeBtn.classList.contains("active"); });
                        scene.add(mesh);
                        modelObjects.push(mesh);
                    });

                   
                    const box = new THREE.Box3();
                    meshes.forEach(mesh => box.expandByObject(mesh));
                    const offset = box.getCenter(new THREE.Vector3());
                    offset.y = box.min.y;
                    const previous = new THREE.Box3();
                    for (const item of modelObjects) {
                        if (item.visible && !meshes.includes(item)) previous.expandByObject(item);
                    }
                    if (!previous.isEmpty()) offset.x = box.min.x - previous.max.x - 0.4;
                    meshes.forEach(mesh => mesh.position.sub(offset));
                    selectObject(meshes[0]);
                    frameModels(meshes);

                    console.log(outlineOnly?'Outline preview loaded.':'AI-generated model loaded successfully.');

                    resolve(true);

                } catch (error) {
                    console.error('Model processing failed:', error);
                    reject(error);
                }
            };

            // HANDLE GLB LOADING ERRORS
            const handleError = (error) => {
                console.error('GLB loading failed:', error);
                reject(new Error('Unable to load the generated 3D model.'));
            };

            // LOAD FRESH MODEL RECEIVED FROM AI BACKEND
            if (local) return processLoadedModel({scene:local});
            if (modelBase64) {
                try {
                    const binaryString = atob(modelBase64);
                    const bytes = new Uint8Array(binaryString.length);

                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }

                    gltfLoader.parse(
                        bytes.buffer,
                        '',
                        processLoadedModel,
                        handleError
                    );

                } catch (error) {
                    handleError(error);
                }

            } else {
                // Keep existing local test-model loading functionality
                gltfLoader.load(
                    './mesh.glb',
                    processLoadedModel,
                    undefined,
                    handleError
                );
            }
        });
    }

    scene.background = new THREE.Color(0x151b30);

    // CAMERA
    const camera = new THREE.PerspectiveCamera(
        45,
        viewport.clientWidth / Math.max(viewport.clientHeight, 1),
        0.1,
        1000
    );

    const initialCameraPosition = new THREE.Vector3(5, 4, 8);
    camera.position.copy(initialCameraPosition);
    camera.lookAt(0, 0, 0);

    // RENDERER
    const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.top = '0';
    renderer.domElement.style.left = '0';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.zIndex = '0';

    viewport.style.position = 'relative';
    viewport.appendChild(renderer.domElement);

    // ORBIT CONTROLS
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.minDistance = 0.05;
    controls.maxDistance = 30;
    controls.target.set(0, 0, 0);

    function orientTripo(geometry) {
        geometry.rotateX(-Math.PI / 2);
        geometry.rotateY(-Math.PI / 2);
        geometry.computeBoundingBox();
    }

    function frameModels(objects) {
        document.getElementById('angle').value='free';
        const view=objects.length===1 && objects[0].geometry?.userData.photoView;
        camera.fov=45;
        camera.updateProjectionMatrix();
        const box = new THREE.Box3();
        for (const obj of objects) if (obj.visible) box.expandByObject(obj);
        controls.enableDamping = false;
        controls.update();
        if (box.isEmpty()) {
            controls.target.set(0, 0, 0);
            camera.position.copy(initialCameraPosition);
        } else {
            box.getCenter(controls.target);
            const half = THREE.MathUtils.degToRad(camera.fov / 2);
            const size=box.getSize(new THREE.Vector3());
            const fit=Math.max(size.x/camera.aspect, size.y+.12*size.z);
            let distance=Math.max(.1,.61*fit/Math.tan(half)+.5*(size.z+.12*size.y));
            if(view && objects[0].quaternion.angleTo(new THREE.Quaternion())<.001){
                const scale=objects[0].scale;
                distance=view.distance*Math.max(scale.x,scale.y,scale.z);
                const radius=Math.max(view.extent[0]/camera.aspect,view.extent[1]);
                camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(1.18*radius/view.distance));
            }
            controls.maxDistance = Math.max(30, distance * 5);
            camera.position.set(0, view ? view.tilt : .12, 1).setLength(distance).add(controls.target);
            camera.near = Math.min(0.01, distance / 1000);
            camera.far = Math.max(1000, distance * 10);
            camera.updateProjectionMatrix();
        }
        controls.update();
        controls.enableDamping = true;
    }

    // CAMERA BUTTONS
    const zoomInBtn = document.getElementById('zoomInBtn');
    const zoomOutBtn = document.getElementById('zoomOutBtn');
    const resetViewBtn = document.getElementById('resetViewBtn');

    if (zoomInBtn) {
        zoomInBtn.addEventListener('click', () => {
            const direction = new THREE.Vector3()
                .subVectors(camera.position, controls.target);

            direction.multiplyScalar(0.8);
            camera.position.copy(controls.target).add(direction);
            controls.update();
        });
    }

    if (zoomOutBtn) {
        zoomOutBtn.addEventListener('click', () => {
            const direction = new THREE.Vector3()
                .subVectors(camera.position, controls.target);

            direction.multiplyScalar(1.25);
            camera.position.copy(controls.target).add(direction);
            controls.update();
        });
    }

    if (resetViewBtn) {
        resetViewBtn.addEventListener('click', () => {
            frameModels(selectedObject ? [selectedObject] : modelObjects);
        });
    }

    // GRID
    const gridHelper = new THREE.GridHelper(
        20,
        20,
        0x53618a,
        0x2b3452
    );
    scene.add(gridHelper);

    // LIGHTING
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.5);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 2);
    directionalLight.position.set(5, 10, 7);
    directionalLight.castShadow = true;
    scene.add(directionalLight);
    const fill=new THREE.HemisphereLight(0xe7edff,0xffefe2,.65);
    scene.add(fill);
    const light=document.getElementById('light');
    light.oninput=()=>{
        const power=light.value/100;
        ambientLight.intensity=1.35*power;
        directionalLight.intensity=1.65*power;
        fill.intensity=.65*power;
        document.getElementById('lightValue').textContent=light.value+'%';
    };
    light.oninput();

    const modelObjects = [];
    let selectedObject = null, selectionHelper = null;

    // TRANSFORM CONTROLS
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.8);
    scene.add(transformControls.getHelper());

    transformControls.addEventListener('dragging-changed', (event) => {
        controls.enabled = !event.value;
    });

    const orientation = document.getElementById('orientation');
    const upright = document.getElementById('upright');
    function updateOrientation() {
        orientation.disabled = !selectedObject || !!selectedObject.userData.locked;
        upright.hidden = !selectedObject || selectedObject.userData.geometryName !== 'AI Mesh' || selectedObject.userData.yUp;
    }
    orientation.onclick = event => {
        const obj = selectedObject;
        if (!obj || obj.userData.locked || !event.target.matches('button')) return;
        const center = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
        if (obj.userData.geometryName === 'AI Mesh' && !obj.userData.yUp) {
            obj.geometry.center();
            obj.position.copy(center);
        }
        if (event.target === upright && !obj.userData.yUp) {
            orientTripo(obj.geometry);
            obj.userData.yUp = true;
            obj.quaternion.identity();
            obj.position.y -= new THREE.Box3().setFromObject(obj).min.y;
        } else if (event.target.dataset.axis) {
            const axis = new THREE.Vector3();
            axis[event.target.dataset.axis] = 1;
            obj.rotateOnWorldAxis(axis, Math.PI / 2);
        } else obj.quaternion.identity();
        obj.updateMatrixWorld(true);
        selectionHelper?.update();
        updateOrientation();
        frameModels([obj]);
    };

    // MODEL INFORMATION
    const modelNameElement = document.getElementById('modelName');
    const modelGeometryElement = document.getElementById('modelGeometry');
    const vertexCountElement = document.getElementById('vertexCount');
    const triangleCountElement = document.getElementById('triangleCount');
    const displayModeElement = document.getElementById('displayMode');
    const selectedObjectElement = document.getElementById('selectedObject');

    // TRANSFORM BUTTONS
    const moveBtn = document.getElementById('moveBtn');
    const rotateBtn = document.getElementById('rotateBtn');
    const scaleBtn = document.getElementById('scaleBtn');
    const transformStatus = document.getElementById('transformStatus');

    // DISPLAY BUTTONS
    const solidBtn = document.getElementById('solidBtn');
    const wireframeBtn = document.getElementById('wireframeBtn');

    // INITIAL INFORMATION
    if (modelNameElement) modelNameElement.textContent = 'No model selected';
    if (modelGeometryElement) modelGeometryElement.textContent = '-';
    if (vertexCountElement) vertexCountElement.textContent = '0';
    if (triangleCountElement) triangleCountElement.textContent = '0';
    if (displayModeElement) displayModeElement.textContent = 'Solid';
    if (selectedObjectElement) selectedObjectElement.textContent = 'None';

    [moveBtn, rotateBtn, scaleBtn].forEach((button) => {
        if (button) button.disabled = true;
    });

    if (transformStatus) {
        transformStatus.textContent = 'Select an object first';
    }

    // UPDATE MODEL INFORMATION
    function updateSelectedModelInfo() {
        if (!selectedObject) return;

        const geometry = selectedObject.geometry;
        const positionAttribute = geometry.getAttribute('position');
        const vertexCount = positionAttribute ? positionAttribute.count : 0;

        const triangleCount = geometry.index
            ? geometry.index.count / 3
            : vertexCount / 3;

        if (modelNameElement) {
            modelNameElement.textContent = selectedObject.userData.name;
        }

        if (modelGeometryElement) {
            modelGeometryElement.textContent = selectedObject.userData.geometryName;
        }

        if (vertexCountElement) {
            vertexCountElement.textContent = vertexCount;
        }

        if (triangleCountElement) {
            triangleCountElement.textContent = triangleCount;
        }

        if (displayModeElement) {
            displayModeElement.textContent =
                [selectedObject.material].flat().some(m => m.wireframe) ? 'Wireframe' : 'Solid';
        }
    }

    // SCENE OUTLINER ELEMENT
    const objectList = document.getElementById('objectList');

    // RENAME MODAL ELEMENTS
    const renameModal = document.getElementById('renameModal');
    const renameInput = document.getElementById('renameInput');
    const confirmRenameBtn = document.getElementById('confirmRenameBtn');
    const cancelRenameBtn = document.getElementById('cancelRenameBtn');

    let objectToRename = null;

    // OPEN RENAME MODAL
    function renameObject(object) {
        if (!renameModal || !renameInput) {
            console.error('Rename modal elements were not found.');
            return;
        }

        objectToRename = object;
        renameInput.value = object.userData.name;
        renameModal.classList.remove('hidden');
        renameInput.focus();
        renameInput.select();
    }

    // SELECT OBJECT
    function selectObject(object) {
        selectedObject = object;

        if (selectionHelper) {
            scene.remove(selectionHelper);
            selectionHelper.geometry.dispose();
            selectionHelper.material.dispose();
            selectionHelper = null;
        }

        selectionHelper = new THREE.BoxHelper(selectedObject, 0x75cdff);
        selectionHelper.visible=!document.getElementById('clean').checked;
        scene.add(selectionHelper);

        if (selectedObject.userData.locked) {
            transformControls.detach();

            [moveBtn, rotateBtn, scaleBtn].forEach((button) => {
                if (button) button.disabled = true;
            });

            if (transformStatus) {
                transformStatus.textContent = 'Object is Locked';
            }
        } else {
            transformControls.attach(selectedObject);
            transformControls.getHelper().visible=!document.getElementById('clean').checked;
            transformControls.setMode('translate');

            [moveBtn, rotateBtn, scaleBtn].forEach((button) => {
                if (button) button.disabled = false;
            });

            if (transformStatus) {
                transformStatus.textContent = 'Mode: Move';
            }
        }

        if (selectedObjectElement) {
            selectedObjectElement.textContent = selectedObject.userData.name;
        }

        updateSelectedModelInfo();
        renderObjectList();

        console.log('Selected:', selectedObject.userData.name);
    }

    // DESELECT OBJECT
    function deselectObject() {
        selectedObject = null;
        transformControls.detach();

        if (selectionHelper) {
            scene.remove(selectionHelper);
            selectionHelper.geometry.dispose();
            selectionHelper.material.dispose();
            selectionHelper = null;
        }

        if (selectedObjectElement) {
            selectedObjectElement.textContent = 'None';
        }

        if (modelNameElement) modelNameElement.textContent = 'No model selected';
        if (modelGeometryElement) modelGeometryElement.textContent = '-';
        if (vertexCountElement) vertexCountElement.textContent = '0';
        if (triangleCountElement) triangleCountElement.textContent = '0';

        [moveBtn, rotateBtn, scaleBtn].forEach((button) => {
            if (button) button.disabled = true;
        });

        if (transformStatus) {
            transformStatus.textContent = 'Select an object first';
        }

        renderObjectList();
        console.log('Object deselected.');
    }

    // DUPLICATE OBJECT
    function duplicateObject(originalObject) {
        const newObject = new THREE.Mesh(
            originalObject.geometry.clone(),
            Array.isArray(originalObject.material) ? originalObject.material.map(m => m.clone()) : originalObject.material.clone()
        );

        newObject.position.copy(originalObject.position);
        newObject.position.x += 1.5;
        newObject.rotation.copy(originalObject.rotation);
        newObject.scale.copy(originalObject.scale);
        newObject.castShadow = originalObject.castShadow;
        newObject.receiveShadow = originalObject.receiveShadow;
        newObject.visible = originalObject.visible;

        const baseName = originalObject.userData.name + ' Copy';

        let newName = baseName;
        let copyNumber = 2;

        while (modelObjects.some(object => object.userData.name === newName)) {
            newName = baseName + ' ' + copyNumber;
            copyNumber++;
        }

        newObject.userData.yUp = originalObject.userData.yUp;
        newObject.userData.name = newName;
        newObject.userData.geometryName = originalObject.userData.geometryName;

        scene.add(newObject);
        modelObjects.push(newObject);

        selectObject(newObject);
        renderObjectList();

        console.log('Object duplicated:', newName);
    }

    // DELETE OBJECT
    function deleteObject(object) {
        if (selectedObject === object) {
            deselectObject();
        }

        scene.remove(object);

        const objectIndex = modelObjects.indexOf(object);

        if (objectIndex !== -1) {
            modelObjects.splice(objectIndex, 1);
        }

        object.geometry.dispose();

        if (Array.isArray(object.material)) {
            object.material.forEach((material) => material.dispose());
        } else {
            object.material.map?.dispose();
            object.material.dispose();
        }

        renderObjectList();
        console.log('Object deleted:', object.userData.name);
    }

    // RENDER SCENE OUTLINER
    function renderObjectList() {
        updateOrientation();
        welcomeContent.classList.toggle("hidden", !!selectedImagePath || modelObjects.length > 0);
        if (!objectList) return;

        objectList.innerHTML = '';

        modelObjects.forEach((object) => {
            const objectRow = document.createElement('div');
            objectRow.className = 'object-list-row';

            // OBJECT NAME BUTTON
            const objectButton = document.createElement('button');
            objectButton.type = 'button';
            objectButton.className = 'object-list-item';
            objectButton.textContent = object.userData.name;

            if (selectedObject === object) {
                objectButton.classList.add('selected');
            }

            if (!object.visible) {
                objectButton.style.opacity = '0.45';
                objectButton.style.textDecoration = 'line-through';
            }

            objectButton.addEventListener('click', () => {
                if (object.visible) {
                    selectObject(object);
                }
            });

            // RENAME BUTTON
            const renameButton = document.createElement('button');
            renameButton.type = 'button';
            renameButton.className = 'visibility-button';
            renameButton.textContent = 'Rename';
            renameButton.title = 'Rename object';

            renameButton.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                renameObject(object);
            });

            // VISIBILITY BUTTON
            const visibilityButton = document.createElement('button');
            visibilityButton.type = 'button';
            visibilityButton.className = 'visibility-button';
            visibilityButton.textContent = object.visible ? 'Hide' : 'Show';
            visibilityButton.title = 'Hide or show object';

            visibilityButton.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();

                object.visible = !object.visible;

                if (!object.visible && selectedObject === object) {
                    deselectObject();
                } else {
                    renderObjectList();
                }
            });

            // LOCK / UNLOCK BUTTON
            const lockButton = document.createElement('button');
            lockButton.type = 'button';
            lockButton.className = 'visibility-button';
            lockButton.textContent = object.userData.locked ? 'Unlock' : 'Lock';
            lockButton.title = 'Lock or unlock object';

            lockButton.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();

                object.userData.locked = !object.userData.locked;

                if (selectedObject === object) {
                    selectObject(object);
                } else {
                    renderObjectList();
                }
            });

            // DUPLICATE BUTTON
            const duplicateButton = document.createElement('button');
            duplicateButton.type = 'button';
            duplicateButton.className = 'visibility-button';
            duplicateButton.textContent = 'Copy';
            duplicateButton.title = 'Duplicate object';

            duplicateButton.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                duplicateObject(object);
            });

            // DELETE BUTTON
            const deleteButton = document.createElement('button');
            deleteButton.type = 'button';
            deleteButton.className = 'visibility-button';
            deleteButton.textContent = 'Del';
            deleteButton.title = 'Delete object';

            deleteButton.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                deleteObject(object);
            });

            objectRow.appendChild(objectButton);
            objectRow.appendChild(renameButton);
            objectRow.appendChild(visibilityButton);
            objectRow.appendChild(lockButton);
            objectRow.appendChild(duplicateButton);
            objectRow.appendChild(deleteButton);

            objectList.appendChild(objectRow);
        });
    }

    // CONFIRM RENAME
    if (confirmRenameBtn) {
        confirmRenameBtn.addEventListener('click', () => {
            if (!objectToRename) return;

            const newName = renameInput.value.trim();

            if (!newName) {
                alert('Object name cannot be empty.');
                renameInput.focus();
                return;
            }

            const oldName = objectToRename.userData.name;
            objectToRename.userData.name = newName;

            if (selectedObject === objectToRename) {
                if (selectedObjectElement) {
                    selectedObjectElement.textContent = newName;
                }

                updateSelectedModelInfo();
            }

            console.log('Object renamed:', oldName, 'to', newName);

            renameModal.classList.add('hidden');
            objectToRename = null;
            renderObjectList();
        });
    }

    // CANCEL RENAME
    if (cancelRenameBtn) {
        cancelRenameBtn.addEventListener('click', () => {
            renameModal.classList.add('hidden');
            objectToRename = null;
        });
    }

    // CLOSE MODAL BY CLICKING BACKGROUND
    if (renameModal) {
        renameModal.addEventListener('click', (event) => {
            if (event.target === renameModal) {
                renameModal.classList.add('hidden');
                objectToRename = null;
            }
        });
    }

    // RENAME WITH ENTER / ESCAPE
    if (renameInput) {
        renameInput.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && confirmRenameBtn) {
                confirmRenameBtn.click();
            }

            if (event.key === 'Escape' && cancelRenameBtn) {
                cancelRenameBtn.click();
            }
        });
    }
    // EXPORT MODEL AS GLB
async function exportModel() {
    try {
        if (modelObjects.length === 0) {
            alert('No 3D model available to export.');
            return;
        }

        const exportScene = new THREE.Scene();

        modelObjects.forEach((object) => {
            if (!object.visible) return;

            const clone = object.clone();

            clone.geometry = object.geometry.clone();

            clone.material = Array.isArray(object.material)
                ? object.material.map(material => material.clone())
                : object.material.clone();

            exportScene.add(clone);
        });

        if (exportScene.children.length === 0) {
            alert('No visible objects available to export.');
            return;
        }

        const result = await gltfExporter.parseAsync(
            exportScene,
            {
                binary: true,
                onlyVisible: true
            }
        );

        const blob = new Blob(
            [result],
            { type: 'model/gltf-binary' }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = url;
        link.download = 'FORMA_Model.glb';

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        URL.revokeObjectURL(url);

        alert('3D model exported successfully!');

    } catch (error) {
        console.error('Model export error:', error);
        alert('Unable to export 3D model.');
    }
}

    // SAVE FORMA PROJECT
    async function saveProject() {
        try {
            const projectData = {
                appName: 'FORMA',
                version: '1.0.0',
                savedAt: new Date().toISOString(),

                objects: modelObjects.map((object) => {
                    const materials = Array.isArray(object.material)
                        ? object.material
                        : [object.material];

                    return {
                        name: object.userData.name,
                        geometryName: object.userData.geometryName,
                        yUp: Boolean(object.userData.yUp),

                        position: {
                            x: object.position.x,
                            y: object.position.y,
                            z: object.position.z
                        },

                        rotation: {
                            x: object.rotation.x,
                            y: object.rotation.y,
                            z: object.rotation.z
                        },

                        scale: {
                            x: object.scale.x,
                            y: object.scale.y,
                            z: object.scale.z
                        },

                        // Save actual AI geometry
                        geometryData: object.userData.geometryName === 'AI Mesh'
                            ? object.geometry.toJSON()
                            : null,

                        // Save material properties
                        materialData: materials.map((material) => ({
                            texture: material.map?.image?.toDataURL?.('image/png') || material.map?.image?.src || null,
                            color: material.color
                                ? material.color.getHex()
                                : 0xffffff,
                            wireframe: Boolean(material.wireframe),
                            roughness: material.roughness ?? 0.5,
                            metalness: material.metalness ?? 0,
                            opacity: material.opacity ?? 1,
                            transparent: Boolean(material.transparent)
                        })),

                        color: materials[0]?.color?.getHex() ?? 0x7967ed,
                        wireframe: Boolean(materials[0]?.wireframe),
                        visible: object.visible,
                        locked: Boolean(object.userData.locked)
                    };
                })
            };

            const result = await window.formaAPI.saveProject(projectData);

            if (result && result.success) {
                alert('FORMA project saved successfully!');
                console.log('Project saved:', result.filePath);
            } else if (result && !result.canceled) {
                alert('Project could not be saved.');
            }

        } catch (error) {
            console.error('Save project error:', error);
            alert('Error while saving FORMA project.');
        }
    }

    // SAVE PROJECT BUTTON
    const saveProjectBtn = document.getElementById('saveProjectBtn');

    if (saveProjectBtn) {
        saveProjectBtn.addEventListener('click', saveProject);
    }
    // EXPORT MODEL BUTTON
const exportBtn = document.getElementById('exportBtn');

if (exportBtn) {
    exportBtn.addEventListener('click', exportModel);
}

// NEW FORMA PROJECT
function newProject() {
    if (busy) return;
    const confirmNew = confirm(
        'Start a new project? Unsaved changes will be lost.'
    );

    if (!confirmNew) {
        return;
    }

    // Clear current selection
    if (selectedObject) {
        deselectObject();
    }

    // Remove all current model objects
    modelObjects.forEach((object) => {
        scene.remove(object);

        object.geometry.dispose();

        if (Array.isArray(object.material)) {
            object.material.forEach((material) => material.dispose());
        } else {
            object.material.map?.dispose();
            object.material.dispose();
        }
    });

    // Empty the object list
    modelObjects.length = 0;
    clearPreview();
    resetViewBtn.click();
    solidBtn.click();

    // Refresh the scene outliner
    renderObjectList();

    console.log('New FORMA project created.');
    alert('New project started successfully!');
}

// LOAD PROJECT BUTTON

// NEW PROJECT BUTTON

// NEW PROJECT USING CTRL + N
document.addEventListener('keydown', (event) => {
    const activeElement = document.activeElement;

    if (
        activeElement &&
        (
            activeElement.tagName === 'INPUT' ||
            activeElement.tagName === 'TEXTAREA' ||
            activeElement.isContentEditable
        )
    ) {
        return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        newProject();
    }
});

const newProjectBtn = document.getElementById('newProjectBtn');

if (newProjectBtn) {
    newProjectBtn.addEventListener('click', newProject);
}

// LOAD PROJECT USING CTRL + O
document.addEventListener('keydown', (event) => {
    const activeElement = document.activeElement;

    if (
        activeElement &&
        (
            activeElement.tagName === 'INPUT' ||
            activeElement.tagName === 'TEXTAREA' ||
            activeElement.isContentEditable
        )
    ) {
        return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        loadProject();
    }
});

const loadProjectBtn = document.getElementById('loadProjectBtn');

if (loadProjectBtn) {
    loadProjectBtn.addEventListener('click', loadProject);
}

    // SAVE PROJECT USING CTRL + S
    document.addEventListener('keydown', (event) => {
        const activeElement = document.activeElement;

        if (
            activeElement &&
            (
                activeElement.tagName === 'INPUT' ||
                activeElement.tagName === 'TEXTAREA' ||
                activeElement.isContentEditable
            )
        ) {
            return;
        }

        if (event.ctrlKey && event.key.toLowerCase() === 's') {
            event.preventDefault();
            saveProject();
        }
    });

    // LOAD FORMA PROJECT
    async function loadProject() {
    if (busy) return;
        try {
            const result = await window.formaAPI.loadProject();

            if (!result || result.canceled) {
                return;
            }

            if (
                !result.success ||
                !result.projectData ||
                !Array.isArray(result.projectData.objects)
            ) {
                alert('Invalid FORMA project file.');
                return;
            }

            const savedObjects = result.projectData.objects;

            // Validate supported objects
            const validObjects = savedObjects.filter((data) => {
                if (!data || typeof data !== 'object') return false;

                if (Object.hasOwn(primitives,data.geometryName)) return true;

                return (
                    data.geometryName === 'AI Mesh' &&
                    data.geometryData &&
                    typeof data.geometryData === 'object'
                );
            });

            if (validObjects.length !== savedObjects.length) {
                throw new Error('Unsupported object');
            }

            const geometryLoader = new THREE.BufferGeometryLoader();

            // Restore saved objects
            const pending=[];
            function restoreTexture(src) {
                if (!src) return null;
                if(typeof src!=='string'||!src.startsWith('data:image/png;base64,'))throw Error('Invalid texture');
                const image=new Image();
                const map=new THREE.Texture(image);
                map.colorSpace=THREE.SRGBColorSpace;
                map.anisotropy=4;
                map.generateMipmaps=false;map.minFilter=THREE.LinearFilter;
                image.src=src;
                pending.push(image.decode().then(()=>{map.needsUpdate=true;}));
                return map;
            }
            const restored = validObjects.map(data => {
                let geometry;

                if (Object.hasOwn(primitives,data.geometryName)) {
                    geometry = primitives[data.geometryName]();
                } else {
                    geometry = geometryLoader.parse(data.geometryData);
                }

                // Restore material properties
                const savedMaterials = Array.isArray(data.materialData)
                    ? data.materialData
                    : [{
                        color: data.color,
                        wireframe: data.wireframe
                    }];

                const materials = savedMaterials.map((saved) => {
                    return new THREE.MeshStandardMaterial({
                        vertexColors: geometry.hasAttribute("color"),
                        side: ['AI Mesh','Plane'].includes(data.geometryName)?THREE.DoubleSide:THREE.FrontSide,
                        map: restoreTexture(saved.texture),
                        color: Number.isFinite(saved.color)
                            ? saved.color
                            : 0x7967ed,

                        wireframe: Boolean(saved.wireframe),
                        roughness: saved.roughness ?? 0.5,
                        metalness: saved.metalness ?? 0.3,
                        opacity: saved.opacity ?? 1,
                        transparent: Boolean(saved.transparent)
                    });
                });

                const material = materials.length === 1
                    ? materials[0]
                    : materials;

                const mesh = new THREE.Mesh(geometry, material);

                mesh.userData.name = data.name || 'Object';
                mesh.userData.geometryName = data.geometryName;
                mesh.userData.locked = Boolean(data.locked);
                mesh.userData.yUp = data.yUp === true;

                mesh.position.set(
                    Number(data.position?.x) || 0,
                    Number(data.position?.y) || 0,
                    Number(data.position?.z) || 0
                );

                mesh.rotation.set(
                    Number(data.rotation?.x) || 0,
                    Number(data.rotation?.y) || 0,
                    Number(data.rotation?.z) || 0
                );

                mesh.scale.set(
                    Number(data.scale?.x) || 1,
                    Number(data.scale?.y) || 1,
                    Number(data.scale?.z) || 1
                );

                mesh.visible = data.visible !== false;
                mesh.castShadow = true;
                mesh.receiveShadow = true;

                return mesh;
            });
            await Promise.all(pending);
            // Clear current selection
            if (selectedObject) {
                deselectObject();
            }

            // Remove existing objects
            modelObjects.forEach((object) => {
                scene.remove(object);

                object.geometry.dispose();

                if (Array.isArray(object.material)) {
                    object.material.forEach((material) => {
                        material.dispose();
                    });
                } else {
                    object.material.map?.dispose();
            object.material.dispose();
                }
            });

            modelObjects.length = 0;
    clearPreview();
    resetViewBtn.click();
    solidBtn.click();
            for (const mesh of restored) {
                modelObjects.push(mesh);
                scene.add(mesh);
            }
            frameModels(restored);
            if (restored.some(o => [o.material].flat().some(m => m.wireframe))) {
                wireframeBtn.classList.add('active');
                solidBtn.classList.remove('active');
                displayModeElement.textContent = 'Wireframe';
            }

            renderObjectList();

            alert('FORMA project loaded successfully!');

            console.log(
                'Project loaded:',
                validObjects.length,
                'objects'
            );

        } catch (error) {
            console.error('Load project error:', error);
            alert('Error while loading FORMA project.');
        }
    }

    // INITIAL OBJECT LIST
    renderObjectList();

    // DELETE OBJECT USING KEYBOARD
    document.addEventListener('keydown', (event) => {
        const activeElement = document.activeElement;

        if (
            activeElement &&
            (
                activeElement.tagName === 'INPUT' ||
                activeElement.tagName === 'TEXTAREA' ||
                activeElement.isContentEditable
            )
        ) {
            return;
        }

        if (event.key === 'Delete' && selectedObject) {
            deleteObject(selectedObject);
            console.log('Object deleted using Delete key.');
        }
    });

    // DUPLICATE OBJECT USING CTRL + D
    document.addEventListener('keydown', (event) => {
        const activeElement = document.activeElement;

        if (
            activeElement &&
            (
                activeElement.tagName === 'INPUT' ||
                activeElement.tagName === 'TEXTAREA' ||
                activeElement.isContentEditable
            )
        ) {
            return;
        }

        if (event.ctrlKey && event.key.toLowerCase() === 'd') {
            event.preventDefault();

            if (selectedObject) {
                duplicateObject(selectedObject);
                console.log('Object duplicated using Ctrl + D.');
            }
        }
    });

    // TRANSFORM MODE BUTTONS
    if (moveBtn) {
        moveBtn.addEventListener('click', () => {
            if (!selectedObject || selectedObject.userData.locked) return;
            transformControls.setMode('translate');
            if (transformStatus) transformStatus.textContent = 'Mode: Move';
        });
    }

    if (rotateBtn) {
        rotateBtn.addEventListener('click', () => {
            if (!selectedObject || selectedObject.userData.locked) return;
            transformControls.setMode('rotate');
            if (transformStatus) transformStatus.textContent = 'Mode: Rotate';
        });
    }

    if (scaleBtn) {
        scaleBtn.addEventListener('click', () => {
            if (!selectedObject || selectedObject.userData.locked) return;
            transformControls.setMode('scale');
            if (transformStatus) transformStatus.textContent = 'Mode: Scale';
        });
    }

    // OBJECT SELECTION WITH RAYCASTING
    let pointerStartX = 0;
    let pointerStartY = 0;
    let pointerDownOnGizmo = false;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    renderer.domElement.addEventListener('pointerdown', (event) => {
        pointerStartX = event.clientX;
        pointerStartY = event.clientY;
        pointerDownOnGizmo = transformControls.axis !== null;
    });

    renderer.domElement.addEventListener('pointerup', (event) => {
        const moveX = Math.abs(event.clientX - pointerStartX);
        const moveY = Math.abs(event.clientY - pointerStartY);

        if (moveX > 5 || moveY > 5 || pointerDownOnGizmo) {
            pointerDownOnGizmo = false;
            return;
        }

        if (transformControls.dragging) return;

        const bounds = renderer.domElement.getBoundingClientRect();

        pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
        pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;

        raycaster.setFromCamera(pointer, camera);

        const intersections = raycaster.intersectObjects(modelObjects, false);

        if (intersections.length > 0) {
            selectObject(intersections[0].object);
        } else {
            deselectObject();
        }

        pointerDownOnGizmo = false;
    });

    // UPDATE SELECTION OUTLINE
    transformControls.addEventListener('objectChange', () => {
        if (selectionHelper) {
            selectionHelper.update();
        }

        updateSelectedModelInfo();
    });

    // SOLID DISPLAY MODE
    if (solidBtn) {
        solidBtn.addEventListener('click', () => {
            modelObjects.forEach((object) => {
                [object.material].flat().forEach(m => { m.wireframe = false; });
            });

            solidBtn.classList.add('active');
            if (wireframeBtn) wireframeBtn.classList.remove('active');

            if (displayModeElement) {
                displayModeElement.textContent = 'Solid';
            }
        });
    }

    // WIREFRAME DISPLAY MODE
    if (wireframeBtn) {
        wireframeBtn.addEventListener('click', () => {
            modelObjects.forEach((object) => {
                [object.material].flat().forEach(m => { m.wireframe = true; });
            });

            wireframeBtn.classList.add('active');
            if (solidBtn) solidBtn.classList.remove('active');

            if (displayModeElement) {
                displayModeElement.textContent = 'Wireframe';
            }
        });
    }

    // RESIZE VIEWPORT
    function resizeViewport() {
        const width = viewport.clientWidth;
        const height = viewport.clientHeight;

        if (width === 0 || height === 0) return;

        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        document.getElementById('resolution').textContent=renderer.domElement.width+' × '+renderer.domElement.height+' px';
    }

    const resizeObserver = new ResizeObserver(resizeViewport);
    resizeObserver.observe(viewport);

    // ANIMATION LOOP
    function animate() {
        requestAnimationFrame(animate);
        if(window.formaAPI.browser&&!imagePreview.classList.contains('hidden'))return;
        controls.update();
        renderer.render(scene, camera);
    }

    animate();

    const el=id=>document.getElementById(id);
    const cutout=createCutout();
    const tools=el('maskTools'),subject=el('subject'),refine=el('refine');
    let lastPhoto=null;
    function showTools(edit) {
        subject.hidden=!offline.checked;
        previewImage.hidden=offline.checked;
        tools.hidden=!edit||!offline.checked;
        el('buildSubject').hidden=!edit;
        el('workArea').hidden=!offline.checked;
        imagePreview.classList.toggle('processing',!edit);
    }
    const retryMask=document.createElement('button');
    retryMask.textContent='Retry detection';
    retryMask.hidden=true;
    if(window.formaAPI.browser)changeImageBtn.before(retryMask);
    retryMask.onclick=async()=>{
        if(busy||!selectedImagePath)return;
        try{await prepareCutout(true)}
        catch(error){if(error.name==='AbortError')clearPreview();else showDetectionError(error)}
    };
    function showDetectionError(error){
        showTools(false);
        retryMask.hidden=false;
        progress.textContent=error.message||'Detection failed. Try again.';
    }
    async function prepareCutout(allowAuto) {
        retryMask.hidden=true;
        if(!offline.checked) {showTools(true);return}
        setBusy(true);
        showTools(false);
        progress.textContent=window.formaAPI.volume?'Detecting subject in browser…':'Selecting subject...';
        let found=false;
        try {
            await previewImage.decode();
            found=await cutout.prepare(previewImage,fastMode.checked);
        } finally {setBusy(false);showTools(true)}
        progress.textContent=found?'Review cutout':'Use Restore or Keep all to select your subject';
        if(cutout.reviewRequired){
            retryMask.hidden=false;
            progress.textContent='Check the selection. Erase background or restore the subject before generating.';
        }else if(allowAuto && automatic.checked && found)generateBtn.click();
    }
    refine.onclick=()=>{
        if(!lastPhoto||busy)return;
        selectedImagePath=lastPhoto.path;
        imageName.textContent=lastPhoto.name;
        previewImage.src=lastPhoto.src;
        imagePreview.classList.remove('hidden');
        welcomeContent.classList.add('hidden');
        showTools(true);
        progress.textContent='Review cutout';
    };
    const autoMode=window.formaAPI.timed?document.createElement('button'):null;
    function qualityMode(fast,timed=false) {
        if(autoMode){
            window.formaAPI.timed=timed;
            autoMode.setAttribute('aria-pressed',timed);
            el('localStatus').textContent=timed?'Auto · 2 min target':'TripoSR · First use up to 1.86 GB';
        }
        fastMode.checked=fast;
        el('quality').setAttribute('aria-pressed',!timed&&!fast);
        el('quick').setAttribute('aria-pressed',!timed&&fast);
        if(window.formaAPI.paired){
            el('qualityNote').textContent=fast?'Fast · Fine mesh · Local models':'Full precision · Fine mesh';
            return;
        }
        if(timed){
            el('qualityNote').textContent='May only estimate depth from the outline';
            return;
        }
        el('qualityNote').textContent=window.formaAPI.webAI?(fast?(location.hostname==='forma-lite.example'?'Outline preview':'TripoSR · Quick mesh'):'TripoSR · Fine mesh'):fast?'Quick mesh preview':'Full precision · Fine mesh';
    }
    el('quality').onclick=()=>qualityMode(false);
    el('quick').onclick=()=>qualityMode(true);
    if(autoMode){
        autoMode.id='timedMode';
        autoMode.textContent='Preview';
        autoMode.onclick=()=>qualityMode(true,true);
        el('quick').after(autoMode);
    }
    el('buildSubject').onclick=()=>generateBtn.click();
    // IMAGE IMPORT FUNCTION
    let decodingImage=false;
    async function importImage(drop) {
        if (busy||decodingImage) return;
        decodingImage=true;
        try {
            const imagePath = typeof drop==='string' ? drop : await window.formaAPI.selectImage();

            if (!imagePath) return;
            if(autoMode){
                window.formaAPI.started=performance.now();
                window.formaAPI.deadline=window.formaAPI.started+102000;
            }
            

            const imageUrl = await window.formaAPI.getImageData(imagePath);

            if (!imageUrl) {
                throw new Error('Unable to load selected image.');
            }

            if (previewImage) {
                const probe = new Image();
                probe.src = imageUrl;
                await probe.decode();
                selectedImagePath = imagePath;
                previewImage.src = imageUrl;
            }

            if (imageName) {
                imageName.textContent = imagePath.split(/[\\/]/).pop();
            }

            if (welcomeContent) {
                welcomeContent.classList.add('hidden');
            }

            if (imagePreview) {
                imagePreview.classList.remove('hidden');
            }

            lastPhoto=null;
            refine.hidden=true;
            cutout.clear();
            await prepareCutout(true);
            console.log('Image loaded successfully:', imagePath.split(/[\\/]/).pop());

        } catch (error) {
            if(error.name==='AbortError'){clearPreview();return}
            console.error('Image upload error:', error);
            if(window.formaAPI.browser&&selectedImagePath&&!imagePreview.classList.contains('hidden')){
                showDetectionError(error);return;
            }
            alert(error.message||'Unable to load image. Please try again.');
        }finally{decodingImage=false}
    }

    // IMAGE UPLOAD BUTTON EVENTS

    
    const offline = document.getElementById('offline');
    const automatic = document.getElementById('automatic');
    const fastMode = document.getElementById('fastMode');
    if(autoMode||window.formaAPI.paired)qualityMode(false);
    const progress = document.getElementById('progress');
    window.formaAPI.onStage(label=>{ progress.textContent = label + '...'; });
    async function localMesh() {
        const source=cutout.snapshot();
        if(window.formaAPI.timed&&!automatic.checked){
            window.formaAPI.started=performance.now();
            window.formaAPI.deadline=window.formaAPI.started+102000;
        }
        async function outline(){
            const mesh=window.formaAPI.volume(source,fastMode.checked&&!window.formaAPI.timed,el('photoDetail').checked);
            await loadAIModel(null,mesh,true);
            mesh.geometry.dispose();
            mesh.material.dispose();
            const elapsed=window.formaAPI.timed?' · '+Math.round((performance.now()-window.formaAPI.started)/1000)+' s':'';
            el('localStatus').textContent='3D preview · Estimated depth'+elapsed;
        }
        if(window.formaAPI.volume && (!window.formaAPI.webAI||(fastMode.checked&&location.hostname==='forma-lite.example')))return outline();
        const {pixels,width,height}=source;
        const start=performance.now();
        const {bytes,cached,engine,preview,glb}=await window.formaAPI.local({pixels,width,height,fast:fastMode.checked});
        if(preview)return outline();
        if(window.formaAPI.browser)progress.textContent='Loading 3D Model';
        if(glb){
            const parsed=await gltfLoader.parseAsync(glb,'');
            const mesh=parsed.scene.getObjectByProperty('isMesh',true);
            if(!mesh||!mesh.geometry.attributes.position?.count)throw Error('GPU returned an empty mesh.');
            const geo=mesh.geometry;
            if(!geo.attributes.normal)geo.computeVertexNormals();
            const colors=geo.attributes.color;
            if(colors?.isInterleavedBufferAttribute||colors?.normalized||colors?.itemSize===4){
                const rgb=new Float32Array(colors.count*3);
                for(let i=0;i<colors.count;i++)rgb.set([colors.getX(i),colors.getY(i),colors.getZ(i)],i*3);
                geo.setAttribute('color',new THREE.BufferAttribute(rgb,3));
            }
            if(!colors)throw Error('GPU mesh has no vertex colors.');
            const map=el('photoDetail').checked?photoSurface(geo,source):null;
            const material=new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.88,side:THREE.DoubleSide});
            await loadAIModel(null,new THREE.Mesh(geo,material));
            geo.dispose();material.dispose();
            el('localStatus').textContent='Generation Complete · GPU';
            return;
        }
        const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
        const [count,n]=new Uint32Array(buffer,0,2);
        if(!count || !n || n%3 || buffer.byteLength!==8+count*15+n*4) throw Error('Invalid local mesh.');
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(buffer,8,count*3).slice(),3));
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer,8+count*12,n).slice(),1));
        const rgb=new Uint8Array(buffer,8+count*12+n*4);
        const linear=new Float32Array(count*3);
        const color=new THREE.Color();
        for(let i=0;i<rgb.length;i+=3) color.setRGB(rgb[i]/255,rgb[i+1]/255,rgb[i+2]/255,THREE.SRGBColorSpace).toArray(linear,i);
        geo.setAttribute('color',new THREE.BufferAttribute(linear,3));
        geo.computeVertexNormals();
        const map=el('photoDetail').checked?photoSurface(geo,source):null;
        const material=new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:0.88,side:THREE.DoubleSide});
        const mesh=new THREE.Mesh(geo,material);
        await loadAIModel(null,mesh);
        const seconds=((performance.now()-(window.formaAPI.timed?window.formaAPI.started:start))/1000).toFixed(1);
        document.getElementById('localStatus').textContent=(window.formaAPI.browser?'Generation Complete · ':'')+(cached?'Reused mesh':engine==='balanced'?'Fast · Fine mesh':engine==='fast'?'Fast':'Quality')+' | '+seconds+' s';
        geo.dispose();material.dispose();
    }

    // GENERATE 3D BUTTON
    const generateBtn = document.getElementById('generateBtn');

    if (generateBtn) {
        generateBtn.addEventListener('click', async () => {
            if(busy)return;

            if (!selectedImagePath) {
                importImage();
                return;
            }

            setBusy(true);
            generateBtn.textContent = 'Generating 3D Model...';

            try {
                if(offline.checked) {
                    showTools(false);
                    progress.textContent='Preparing image...';
                    await localMesh();
                    lastPhoto={path:selectedImagePath,src:previewImage.src,name:imageName.textContent};
                    refine.hidden=false;
                    clearPreview(true);
                    return;
                }

                // Send selected image to the secure Electron backend
                const result = await window.formaAPI.generate3D(
                    selectedImagePath
                );

                if (!result || !result.success || !result.modelBase64) {
                    throw new Error(
                        result?.error || '3D generation failed.'
                    );
                }

                generateBtn.textContent = 'Loading Generated Model...';

                // Load the newly generated GLB into Three.js
                await loadAIModel(result.modelBase64);

                clearPreview();
                status.textContent = 'Connected';

            } catch (error) {
                if(error.name==='AbortError')return;
                console.error('AI generation error:', error);

                if (error.message.includes('Open Connect Kaggle')) { open.click(); return; }
                alert(
                    'Unable to generate 3D model.\n\n' +
                    error.message
                );

            } finally {
                progress.textContent="";
                setBusy(false);
                if(selectedImagePath)showTools(true);
                generateBtn.textContent = 'Generate 3D';
            }
        });
    }

    if (startImportBtn) {
        startImportBtn.addEventListener('click', importImage);
    }

    if (importBtn) {
        importBtn.addEventListener('click', importImage);
    }

    if (changeImageBtn) {
        changeImageBtn.addEventListener('click', importImage);
    }

    // REMOVE IMAGE BUTTON
    function clearPreview(keep=false) {
        if(keep!==true){lastPhoto=null;refine.hidden=true;cutout.clear();}
        progress.textContent='';
        selectedImagePath = null;
        previewImage.removeAttribute('src');
        imageName.textContent = '';
        imagePreview.classList.add('hidden');
        renderObjectList();
    }
    removeImageBtn.onclick = ()=>{if(!busy)clearPreview()};

    let busy = false;
    let clockId;
    function setClock(active) {
        clearInterval(clockId);
        const footer=document.querySelector('.viewport-footer span');
        footer.textContent='Ready';
        if(!active)return;
        const start=Date.now();
        footer.textContent='Processing';
        clockId=setInterval(()=>{footer.textContent='Processing  /  '+Math.floor((Date.now()-start)/1000)+' s'},1000);
    }
    const sample = document.getElementById('sample');
    function setBusy(value) {
        busy = value;
        if(autoMode)autoMode.disabled=value;
        if(value)retryMask.hidden=true;
        setClock(value);
        for (const btn of [offline, automatic, fastMode, tools, refine, el("quick"),el("quality"),el("photoDetail"),el("buildSubject"),sample, importBtn, changeImageBtn, removeImageBtn, generateBtn, loadProjectBtn, newProjectBtn]) btn.disabled = value;
    }
    sample.onclick = async () => {
        setBusy(true);
        try { await loadAIModel(); clearPreview(); }
        catch (error) { alert(error.message); }
        finally { setBusy(false); }
    };
    setupModeling({scene,modelObjects,transformControls,selectObject,frameModels,duplicateObject,
        selected:()=>selectedObject, refresh:()=>selectionHelper?.update(), busy:()=>busy});
    setupStudio({viewport,renderer,camera,scene,controls,gridHelper,transformControls,
        selection:()=>selectionHelper,modelObjects,importImage});
    const status = document.getElementById('backendStatus');
    const check = document.getElementById('checkBackend');
    check.onclick = async () => {
        check.disabled = true;
        status.textContent = 'Checking...';
        try { status.textContent = await window.formaAPI.health(); }
        catch { status.textContent = 'Connection failed'; }
        finally { check.disabled = false; }
    };
    const dialog = document.getElementById('connection');
    const open = document.getElementById('configureBackend');
    const secret = document.getElementById('secret');
    const feedback = document.getElementById('feedback');
    const submit = document.getElementById('connectNow');
    const dismiss = document.getElementById('dismiss');
    open.onclick = () => {
        feedback.textContent = '';
        dialog.showModal();
    };
    dismiss.onclick = () => dialog.close();
    dialog.oncancel = event => { if (submit.disabled) event.preventDefault(); };
    dialog.onclose = () => { secret.value = ''; };
    document.getElementById('credentials').onsubmit = async event => {
        event.preventDefault();
        submit.disabled = dismiss.disabled = true;
        feedback.textContent = 'Checking connection...';
        try {
            const result = await window.formaAPI.connect(document.getElementById('tunnel').value, secret.value);
            if (result === 'Connected') {
                status.textContent = result;
                dialog.close();
            } else feedback.textContent = result;
        } catch { feedback.textContent = 'Could not connect. Check your tunnel.'; }
        finally { submit.disabled = dismiss.disabled = false; }
    };
    offline.onchange=()=>{
        el('localOptions').hidden=!offline.checked;
        el('engineStatus').textContent=offline.checked?'Local engine':'Kaggle engine';
        if(selectedImagePath)prepareCutout(false).catch(e=>alert(e.message));
        document.getElementById('cloud').hidden=offline.checked;
        document.getElementById('localStatus').hidden=!offline.checked;
        automatic.parentElement.hidden=!offline.checked;
        fastMode.parentElement.hidden=!offline.checked;
        if(!offline.checked) check.click();
    };
});

